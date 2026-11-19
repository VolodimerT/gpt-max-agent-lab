"""Exact-SHA local LAB gate. Run in a dedicated checkout with disposable Docker."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
HUB = ROOT / 'infra/ai-hub'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('sha')
parser.add_argument('--private', type=Path, required=True)
parser.add_argument('--evidence', type=Path, required=True)
parser.add_argument('--sdk-root', type=Path, required=True)
parser.add_argument('--sdk-python', type=Path, required=True)
parser.add_argument('--hub-python', type=Path, required=True)
parser.add_argument('--pip-audit', type=Path, required=True)
parser.add_argument('--docker-filesystem', type=Path, required=True,
                    help='Local mount backing Docker storage, measured on the Docker host')
parser.add_argument('--ca-bundle', type=Path)
args = parser.parse_args()

def source():
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    tracked = subprocess.check_output(['git', 'status', '--porcelain', '-uno'], cwd=ROOT)
    if head != args.sha or tracked:
        raise SystemExit('Expected the exact full SHA and a clean tracked checkout')
    return head

head = source()
private, output = args.private.resolve(), args.evidence.resolve()
if ROOT in private.parents or ROOT in output.parents or private == output:
    raise SystemExit('Use separate directories outside the checkout for secrets and evidence')
private.mkdir(mode=0o700, parents=True, exist_ok=False)
output.mkdir(mode=0o700, parents=True, exist_ok=False)
records = []
env = {**os.environ, 'PYTHONDONTWRITEBYTECODE': '1',
       'PYTHONPATH': ':'.join(str(ROOT / p) for p in ('infra/ai-hub', 'agent-engine-a1', 'android-control-a3'))}
if args.ca_bundle:
    env.update(REQUESTS_CA_BUNDLE=str(args.ca_bundle.resolve()), npm_config_cafile=str(args.ca_bundle.resolve()))

def record(name, command, cwd=ROOT, *, blocked=None):
    path = output / f'{name}.log'
    with path.open('wb') as log:
        if blocked:
            log.write((blocked + '\n').encode())
            status, exit_code = 'BLOCKED', None
        else:
            try:
                result = subprocess.run(list(map(str, command)), cwd=cwd, env=env, stdout=log,
                                        stderr=subprocess.STDOUT, timeout=900)
                exit_code = result.returncode
                status = 'PASS' if exit_code == 0 else 'FAIL'
            except (OSError, subprocess.TimeoutExpired) as error:
                log.write((str(error) + '\n').encode())
                status, exit_code = 'BLOCKED', None
    records.append({'name': name, 'command': list(map(str, command)), 'cwd': str(cwd),
                    'status': status, 'exit_code': exit_code,
                    'log_sha256': hashlib.sha256(path.read_bytes()).hexdigest()})
    (output/'commands.json').write_text(json.dumps({'head': head, 'results': records}, indent=2)+'\n')
    return status == 'PASS'

record('prior-evidence', ['sha256sum', '-c', '../SHA256SUMS'],
       ROOT/'final-recovery-20261115/delivery')
record('engine-sdk', [args.sdk_python, '-B', 'agent-engine-a1/validate.py',
                      '--sdk-root', args.sdk_root, '--output', output/'engine'])
record('control', [args.hub_python,'-B','-m','unittest','discover','-s','android-control-a3','-v'])
record('hub', ['make', 'unit', f'PYTHON={args.hub_python}'], HUB)
record('legacy', [args.hub_python,'-B','-m','unittest','discover','-s','ci','-v'])
record('runtime-versions', ['node','--version'])
record('audit-broker', ['npm','audit','--package-lock-only','--json'], ROOT/'sdk-broker-smoke')
node = subprocess.run(['node','--version'], capture_output=True, text=True)
broker = False
if node.returncode == 0 and node.stdout.strip() == 'v24.22.1':
    broker = record('broker-install', ['npm','ci','--prefix','sdk-broker-smoke','--ignore-scripts','--no-audit','--no-fund'])
record('broker', ['node','--test','--test-reporter=tap','sdk-broker-smoke/test/preparation.test.mjs',
                  'sdk-transport-review/verify-job.test.mjs'],
       blocked=None if broker else 'Pinned Node 24.22.1 and locked npm install are required')
for profile, lock in [('sdk','agent-engine-a1/requirements.lock'),('hub','infra/ai-hub/requirements.lock')]:
    record(f'audit-{profile}', [args.pip_audit,'--disable-pip','--no-deps','--format','json','-r',lock])
docker = record('docker-server', ['docker','info','--format','{{.Driver}} {{.DockerRootDir}}'])
def disk_reason(minimum_gib):
    if not docker:
        return 'Docker daemon unavailable'
    free = shutil.disk_usage(args.docker_filesystem).free
    if free < minimum_gib * 1024**3:
        return f'Docker filesystem has {free} available bytes. Gate requires {minimum_gib} GiB free.'
    return None
record('postgres', [args.hub_python,'-B','final-recovery-20261115/scripts/postgres_lab.py',
                    private/'postgres',output/'postgres'], blocked=disk_reason(0.75))
wheel_cmd = ['sh','scripts/prepare-wheels.sh']
if args.ca_bundle:
    wheel_cmd.append(args.ca_bundle.resolve())
block = disk_reason(3)
wheels = record('docker-wheels', wheel_cmd, HUB, blocked=block)
stack = record('docker-stack-restore',
               ['sh','scripts/ci-lab.sh',private/'stack',output/'stack'], HUB,
               blocked=block or (None if wheels else 'Hash-locked wheel preparation failed'))
if stack:
    record('docker-image-ids',['docker','image','inspect','--format','{{.Id}} {{json .RepoDigests}}',
                               'gptmax-h1:lab','gptmax-h1-ingress:lab',
                               'postgres:17-alpine','redis:7.4-alpine'])
source()
raise SystemExit(0 if all(r['status']=='PASS' for r in records) else 1)
