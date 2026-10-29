#!/usr/bin/env python3
"""Record real local commands, exit status and logs without capturing environment secrets."""
import datetime, hashlib, json, pathlib, subprocess, sys, time
root = pathlib.Path(__file__).resolve().parent
name, cwd, *command = sys.argv[1:]
if not name.replace('-', '').replace('_', '').isalnum():
    raise SystemExit('invalid log name')
evidence = root / 'evidence'
evidence.mkdir(exist_ok=True)
start = datetime.datetime.now(datetime.timezone.utc).isoformat()
before = time.monotonic()
with (evidence / (name + '.log')).open('wb') as log:
    try:
        result = subprocess.run(command, cwd=root / cwd, stdout=log, stderr=subprocess.STDOUT, timeout=600)
        code = result.returncode
    except subprocess.TimeoutExpired:
        log.write(b'\nP07_RUNNER_TIMEOUT: not a passing run\n')
        code = 124
data = {'command': command, 'cwd_relative_to_package': cwd, 'started_utc': start,
        'elapsed_seconds': round(time.monotonic()-before, 3), 'exit_code': code,
        'log_sha256': hashlib.sha256((evidence / (name+'.log')).read_bytes()).hexdigest()}
data['command_sha256'] = hashlib.sha256(json.dumps({'cwd': cwd, 'argv': command}, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
(evidence / (name + '.json')).write_text(json.dumps(data, indent=2)+'\n')
print(json.dumps({'name': name, **data}))
sys.exit(code if code >= 0 else 128-code)
