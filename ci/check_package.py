"""Stdlib-only package policy check; no provider, network, or billing calls."""
import json
from pathlib import Path
import re

ROOT=Path(__file__).resolve().parents[1]

def check(root=ROOT):
    workflow=json.loads((root/'.github/workflows/sdk-offline.yml').read_text())
    if set(workflow['on'])!={'workflow_dispatch'} or workflow['permissions']!={'contents':'read'}:
        raise ValueError('triggers_or_permissions')
    if len(workflow['jobs'])!=1:raise ValueError('job_count')
    job=workflow['jobs']['sdk-smoke']
    if job['runs-on']!='ubuntu-24.04' or job['timeout-minutes']!=10:raise ValueError('runner_or_budget')
    if workflow['on']['workflow_dispatch']['inputs']['free_only_confirmed']['default'] is not False:
        raise ValueError('owner_gate_default')
    if workflow['on']['workflow_dispatch']['inputs']['lifecycle_stage_confirmed']['default'] is not False:
        raise ValueError('lifecycle_owner_gate_default')
    required=["github.event.repository.private == true","github.repository == 'VolodimerT/gpt-max-agent-lab'","github.actor == 'VolodimerT'","github.run_attempt == 1","github.run_number == 2","inputs.lifecycle_stage_confirmed == true","inputs.free_only_confirmed == true","github.sha == inputs.lab_commit","github.ref == 'refs/heads/main'"]
    if any(x not in job['if'] for x in required):raise ValueError('owner_or_commit_gate')
    actions=[]
    for step in job['steps']:
        if 'uses' in step:
            if not re.fullmatch(r'actions/(checkout|setup-python)@[a-f0-9]{40}',step['uses']):raise ValueError('action_pin')
            actions.append(step)
            if 'checkout@' in step['uses'] and step['with'].get('persist-credentials') is not False:raise ValueError('persistent_token')
    sdk=[s for s in actions if s.get('with',{}).get('repository')=='openai/openai-agents-python']
    if len(sdk)!=1 or sdk[0]['with']['ref']!='0dc4cf152bff1f50bdc0e41f28808563406545b2':raise ValueError('sdk_pin')
    content=(root/'.github/workflows/sdk-offline.yml').read_text()
    if any(x in content for x in ('secrets.','upload-artifact@','actions/cache@','pull_request_target','self-hosted','id-token')):raise ValueError('forbidden_capability')
    if '--require-hashes' not in content or '--only-binary=:all:' not in content or 'env -i' not in content:raise ValueError('dependency_or_runtime_boundary')
    lock=(root/'requirements.lock').read_text()
    lines=lock.replace('\\\n',' ').splitlines()
    pins=[l for l in lines if l and not l.startswith(('#','-',' '))]
    if len(pins)!=43 or any(not re.match(r'^[a-z0-9-]+==[a-zA-Z0-9.+_-]+',l) or '--hash=sha256:' not in l for l in pins):raise ValueError('lock_pin_or_hash')
    if any(x in lock for x in ('git+','--extra-index','--trusted-host','-e ')):raise ValueError('lock_source')
    return {'status':'PASS_LOCAL_POLICY','dependency_pins':len(pins),'wheel_hashes':lock.count('--hash=sha256:'),'github_job_executed':False}

if __name__=='__main__':
    print(json.dumps(check(),sort_keys=True))
