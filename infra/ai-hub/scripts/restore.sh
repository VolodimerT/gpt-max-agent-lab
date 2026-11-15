#!/bin/sh
# Explicit empty-target drill, NOT an overwrite/production restore tool.
set -eu
cd "$(dirname "$0")/.."
if [ "$#" -ne 2 ] || [ "$2" != '--empty-lab-target' ]; then echo 'usage: restore.sh /private/backup --empty-lab-target' >&2; exit 2; fi
backup=$(cd "$1" && pwd)
umask 077
# Keep the original private backup permissions. Compose uses bind-mounted inodes;
# a non-root helper needs a readable staging mount, protected on the host by its
# private0700 parent. Only these newly created staging copies are removed.
staging=$(mktemp -d "${TMPDIR:-/tmp}/gptmax-h1-restore.XXXXXX")
trap 'rm -rf "$staging"' EXIT HUP INT TERM
PYTHONPATH="$PWD" python3 - "$backup" "$staging/input" <<'PY'
import pathlib,shutil,sys
from hub.restore import validate_archive
source=pathlib.Path(sys.argv[1]);target=pathlib.Path(sys.argv[2])
validate_archive(source)
target.mkdir();target.chmod(0o755)
for name in ('SHA256.json','database.dump','runtime.tar','images.json'):
 shutil.copyfile(source/name,target/name);(target/name).chmod(0o444)
PY
input="$staging/input"
# Refuse any API/worker process, any existing tables or task artifacts.
running=$(docker compose --profile lab ps --status running -q api worker)
if [ -n "$running" ]; then echo 'stop target API/worker first' >&2; exit 2; fi
docker compose run --rm --no-deps -T -v "$input:/backup:ro" api python -B -c 'from pathlib import Path; from hub.restore import validate_archive; validate_archive(Path("/backup"))'
tables=$(docker compose exec -T postgres sh -ec 'PGPASSWORD="$(cat /run/secrets/db_admin)" psql -U postgres -d gptmax -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema IN ('"'"'hub'"'"','"'"'public'"'"')"')
if [ "$tables" != 0 ]; then echo 'target DB must be empty' >&2; exit 2; fi
docker compose run --rm --no-deps -T -v "$backup:/backup:ro" api python -B -c 'from pathlib import Path; p=Path("/state/tasks"); exit(2 if p.exists() and any(p.iterdir()) else 0)'
# A SQL restore error must leave the target unchanged. Migrate re-establishes the app role.
docker compose exec -T postgres sh -ec 'PGPASSWORD="$(cat /run/secrets/db_admin)" pg_restore -U postgres -d gptmax --no-owner --no-acl --single-transaction' < "$input/database.dump"
docker compose run --rm --no-deps -T -v "$input:/backup:ro" api python -B -m hub.restore /backup
docker compose run --rm migrate
docker compose run --rm --no-deps -T api python -B -m hub.recovery
echo 'Restore complete, execution remains stopped. Verify every canonical task/anchor before starting API.'
