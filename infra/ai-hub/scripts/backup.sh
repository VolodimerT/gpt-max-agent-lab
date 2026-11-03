#!/bin/sh
# Run from infra/ai-hub with COMPOSE env configured. Quiesces ONLY this LAB stack.
# Never uses down -v, resets anchors, or resumes workers automatically.
set -eu
cd "$(dirname "$0")/.."
if [ "$#" -ne 1 ]; then echo 'usage: backup.sh /new/private/backup-directory' >&2; exit 2; fi
destination=$1
if [ -e "$destination" ]; then echo 'destination must not exist' >&2; exit 2; fi
umask 077
mkdir -p "$destination"
destination=$(cd "$destination" && pwd)
docker compose --profile lab stop worker api
docker compose exec -T postgres sh -ec 'PGPASSWORD="$(cat /run/secrets/db_admin)" pg_dump -U postgres -d gptmax -Fc' > "$destination/database.dump"
# All canonical SQLite DB/WAL/SHM files and independent anchors stay together.
docker compose run --rm --no-deps -T api python -B -c 'import sys,tarfile; t=tarfile.open(fileobj=sys.stdout.buffer,mode="w|"); t.add("/state/tasks",arcname="tasks"); t.close()' > "$destination/runtime.tar"
docker compose images --format json > "$destination/images.json"
python3 - "$destination" <<'PY'
import hashlib,json,pathlib,sys
root=pathlib.Path(sys.argv[1])
files={}
for p in root.iterdir():
 if not p.is_file(): continue
 h=hashlib.sha256()
 with p.open('rb') as f:
  for block in iter(lambda:f.read(1048576),b''):h.update(block)
 files[p.name]=h.hexdigest()
(root/'SHA256.json').write_text(json.dumps(files,sort_keys=True,indent=2)+'\n')
PY
echo 'Backup complete; API/workers remain stopped. Encrypt before off-host transfer. Restart explicitly after review.'
