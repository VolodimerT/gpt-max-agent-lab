"""Stage-three real SDK bridge harness. Dormant; no SDK => BLOCKED, never mock PASS."""
import asyncio
import hashlib
import json
import os
from pathlib import Path
import secrets
import sys
import tempfile
sys.path.insert(0,str(Path(__file__).resolve().parent))
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'bridge'))
from broker import Broker,digest,fixture_grant
from fixture import task,registry
from run_smoke import check_source,offline
from verify_lifecycle import verify as verify_lifecycle

PRIOR_SHA='29253987d08d635b1b005cb5be758d92b916d2f4914dba51e2dea6dc3eb7e8ce'
def prerequisite():
    raw=(ROOT/'evidence/lifecycle-sdk-pass.json').read_bytes()
    if hashlib.sha256(raw).hexdigest()!=PRIOR_SHA:raise ValueError('prior_hash')
    value=json.loads(raw);verify_lifecycle(value)
    if value['workflow']['GITHUB_RUN_ID']!='40457743047'or value['workflow']['GITHUB_SHA']!='b6321b281a602ec8eac881dce4dca2580ee55ae9':raise ValueError('prior_identity')

async def run_case():
    from sdk_runner import execute
    packet=task();current=registry(packet);key=secrets.token_bytes(32)
    # Clock and grant are synthetic test fixtures, not real owner authorization or production time policy.
    grant=fixture_grant(packet,key)
    with tempfile.TemporaryDirectory(prefix='gptmax-synthetic-bridge-')as directory:
        path=str(Path(directory)/'synthetic.sqlite');b=Broker(path,key,enabled=True)
        try:
            row=b.submit(packet,grant,current,'synthetic_sdk_bridge_one')
            assert b.submit(packet,grant,current,'synthetic_sdk_bridge_one')['run_id']==row['run_id']
            cp=b.checkpoint(row['run_id'],packet['project_id']);b.close();b=Broker(path,key,enabled=True)
            b.begin(packet,grant,current,cp)
            try:candidate,sdk=await asyncio.wait_for(execute(packet),3)
            except BaseException:
                b.fail(row['run_id'],packet['project_id'],'failed');raise
            receipt=b.finish(packet,grant,current,row['run_id'],candidate)
            events=b.journal(row['run_id'],packet['project_id']);assert len(events)==4
            assert b.read(row['run_id'],packet['project_id'])['state']=='succeeded'
            return {'packet_digest':digest(packet),'candidate':candidate,'receipt':receipt,'events':events,'sdk':sdk,'broker_checkpoint_reopened':True,'sdk_cross_process_resume_tested':False,'grant_origin':'synthetic_fixture_not_owner_approval'}
        finally:b.close()

def main():
    base={'format':'gptmax.lab.bridge-result.v1','sdk_runtime_executed':False,'real_llm_executed':False,'provider_calls':0,'production_task_transition':False,'prerequisite_run_id':'40457743047','prerequisite_file_sha256':PRIOR_SHA}
    try:
        if len(sys.argv)!=1:raise ValueError('no_user_arguments')
        prerequisite();identity=check_source()
    except FileNotFoundError:
        print(json.dumps({**base,'status':'BLOCKED_SDK_SOURCE_UNAVAILABLE'}));return 78
    except Exception as error:
        print(json.dumps({**base,'status':'REJECTED_SOURCE_OR_PREREQUISITE','error_class':type(error).__name__}));return 2
    os.environ['OPENAI_AGENTS_DISABLE_TRACING']='1';audit=offline.OfflineAudit();sys.addaudithook(audit)
    try:
        value=asyncio.run(asyncio.wait_for(run_case(),8))
        if audit.denied:raise ValueError('network_or_process_attempt')
        result={**base,**identity,'sdk_runtime_executed':True,'status':'PASS_SYNTHETIC_SDK_BRIDGE','network_attempts':0,'bridge':value,'workflow':{k:os.environ.get(k)for k in ['GITHUB_REPOSITORY','GITHUB_RUN_ID','GITHUB_RUN_NUMBER','GITHUB_RUN_ATTEMPT','GITHUB_SHA','GITHUB_JOB']}}
        result['result_sha256']=digest(result);print(json.dumps(result,sort_keys=True,ensure_ascii=False));return 0
    except Exception as error:
        print(json.dumps({**base,'status':'FAILED_BRIDGE_CHECK','sdk_runtime_executed':None,'error_class':type(error).__name__,'denied_events':audit.denied}));return 1

if __name__=='__main__':raise SystemExit(main())
