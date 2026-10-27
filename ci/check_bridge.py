"""Policy for an unexecuted third-job candidate; no quota or owner approval inferred."""
import hashlib
import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from check_package import check
ROOT=Path(__file__).resolve().parents[1]
def verify_policy(root=ROOT):
    check(root)
    w=json.loads((root/'.github/workflows/bridge-offline.yml').read_text())
    if set(w['on'])!={'workflow_dispatch'}or w['permissions']!={'contents':'read'}or set(w['jobs'])!={'bridge-smoke'}:raise ValueError('triggers_or_permissions')
    if w['concurrency']!={'group':'isolated-sdk-bridge','cancel-in-progress':False}:raise ValueError('concurrency')
    inputs=w['on']['workflow_dispatch']['inputs']
    if set(inputs)!={'free_only_confirmed','bridge_stage_confirmed','lab_commit'}:raise ValueError('inputs')
    if any(inputs[k].get('default')is not False or inputs[k].get('required')is not True for k in ['free_only_confirmed','bridge_stage_confirmed']):raise ValueError('owner_flag_default')
    j=w['jobs']['bridge-smoke'];required=["github.event.repository.private == true","github.repository == 'VolodimerT/gpt-max-agent-lab'","github.actor == 'VolodimerT'","github.run_attempt == 1","github.run_number == 1","inputs.bridge_stage_confirmed == true","inputs.free_only_confirmed == true","github.sha == inputs.lab_commit","github.ref == 'refs/heads/main'"]
    if j['runs-on']!='ubuntu-24.04'or j['timeout-minutes']!=10 or any(v not in j['if']for v in required):raise ValueError('job_gate')
    old=json.loads((root/'.github/workflows/sdk-offline.yml').read_text())['jobs']['sdk-smoke']
    if j['steps'][:3]!=old['steps'][:3]or j['steps'][4]!=old['steps'][4]:raise ValueError('source_or_dependency_change')
    text=(root/'.github/workflows/bridge-offline.yml').read_text()
    if any(x in text for x in ['secrets.','upload-artifact@','actions/cache@','pull_request_target','self-hosted','id-token','curl ','wget ']):raise ValueError('forbidden_capability')
    for required in ['timeout --signal=TERM --kill-after=2s 30s env -i','ci/run_bridge.py','ci/verify_bridge.py']:
        if required not in text:raise ValueError('execution_boundary')
    for line in (root/'SHA256SUMS').read_text().splitlines():
        sha,name=line.split('  ',1)
        if name.startswith('/')or '..'in Path(name).parts or hashlib.sha256((root/name).read_bytes()).hexdigest()!=sha:raise ValueError('file_integrity')
    return {'status':'PASS_LOCAL_BRIDGE_POLICY','sdk_bridge_executed':False,'third_job_authorized':False}
if __name__=='__main__':print(json.dumps(verify_policy(),sort_keys=True))
