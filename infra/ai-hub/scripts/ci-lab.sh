#!/bin/sh
# Local CI entrypoint; creates only NEW synthetic LAB resources. Never GitHub Actions.
set -eu
if [ "$#" -ne 2 ] || [ -z "$1" ] || [ -z "$2" ]; then echo 'usage: ci-lab.sh /new/private-config /new/evidence' >&2; exit 2; fi
cd "$(dirname "$0")/.."
private=$1
output=$2
if [ -e "$private" ] || [ -e "$output" ]; then echo 'new directories required' >&2; exit 2; fi
mkdir -p "$output"
output=$(cd "$output" && pwd)
python3 scripts/lab-config.py "$private"
private=$(cd "$private" && pwd)
python3 - "$private/compose.env" <<'PY'
import pathlib,sys,uuid,socket
p=pathlib.Path(sys.argv[1])
while True:
 with socket.socket() as a,socket.socket() as b:
  a.bind(('127.0.0.1',0));port=a.getsockname()[1]
  if port>=65535:continue
  try:b.bind(('127.0.0.1',port+1))
  except OSError:continue
  break
p.write_text(p.read_text().replace('gptmax-h1-lab','gptmax-h1-ci-'+uuid.uuid4().hex[:8]).replace('HUB_PORT=8443','HUB_PORT='+str(port)))
PY
unset COMPOSE_PROJECT_NAME COMPOSE_FILE COMPOSE_PROFILES
export COMPOSE_ENV_FILES="$private/compose.env"
phase() {
 name=$1; shift
 if "$@" > "$output/$name.log" 2>&1; then status=0; else status=$?; fi
 python3 - "$output" "$name" "$status" "$@" <<'PY'
import datetime,hashlib,json,pathlib,sys
root=pathlib.Path(sys.argv[1]);name=sys.argv[2];path=root/'commands.json'
rows=json.loads(path.read_text()) if path.exists() else []
rows.append({'name':name,'argv':sys.argv[4:],'exit_code':int(sys.argv[3]),'completed_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'log_sha256':hashlib.sha256((root/(name+'.log')).read_bytes()).hexdigest()})
path.write_text(json.dumps(rows,indent=2)+'\n')
PY
 if [ "$status" -ne 0 ]; then exit "$status"; fi
}
phase unit make unit
phase regression make regression
phase config docker compose --profile lab --profile ops config --quiet
phase build docker compose build
phase start make start-lab-dependencies
phase stack python3 -B tests/stack_qa.py "$COMPOSE_ENV_FILES" "$output/stack"
phase restore python3 -B tests/restore_drill.py "$COMPOSE_ENV_FILES" "$private/restore" "$output/restore"
echo 'Local CI passed. Synthetic backup/private volumes remain for inspection; no automatic deletion or worker restart.'
