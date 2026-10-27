"""Bridge result format fixtures only; none of these tests executes an SDK."""
import copy
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridge'))
from broker import Broker,digest,fixture_grant
from fixture import task,registry,unit_candidate
from verify_bridge import verify

def format_fixture():
    packet=task();key=b'public_synthetic_unit_key_32_bytes_only';b=Broker(':memory:',key,enabled=True);g=fixture_grant(packet,key);c=registry(packet)
    try:
        row=b.submit(packet,g,c,'synthetic_format_fixture');cp=b.checkpoint(row['run_id'],packet['project_id']);b.begin(packet,g,c,cp);candidate=unit_candidate(packet);receipt=b.finish(packet,g,c,row['run_id'],candidate)
        value={'format':'gptmax.lab.bridge-result.v1','sdk_runtime_executed':True,'real_llm_executed':False,'provider_calls':0,'production_task_transition':False,'prerequisite_run_id':'40457743047','prerequisite_file_sha256':'29253987d08d635b1b005cb5be758d92b916d2f4914dba51e2dea6dc3eb7e8ce','sdk_commit':'0dc4cf152bff1f50bdc0e41f28808563406545b2','sdk_version':'0.24.0','load_method':'verified_source_checkout','status':'PASS_SYNTHETIC_SDK_BRIDGE','network_attempts':0,'bridge':{'packet_digest':digest(packet),'candidate':candidate,'receipt':receipt,'events':b.journal(row['run_id'],packet['project_id']),'sdk':{'scripted_model_calls':2,'fixed_tool_effects':1,'real_llm_executed':False,'provider_calls':0},'broker_checkpoint_reopened':True,'sdk_cross_process_resume_tested':False,'grant_origin':'synthetic_fixture_not_owner_approval'},'workflow':{'GITHUB_REPOSITORY':'VolodimerT/gpt-max-agent-lab','GITHUB_RUN_ID':'999999997','GITHUB_RUN_NUMBER':'1','GITHUB_RUN_ATTEMPT':'1','GITHUB_SHA':'a'*40,'GITHUB_JOB':'bridge-smoke'}}
        return sign(value)
    finally:b.close()

def sign(value):
    value={k:v for k,v in value.items()if k!='result_sha256'};return {**value,'result_sha256':digest(value)}

class Verifier(unittest.TestCase):
    def test_complete_format_fixture_only(self):self.assertTrue(verify(format_fixture()))
    def test_no_empty_partial_or_lifecycle_pass(self):
        for v in [{},{'format':'gptmax.lab.bridge-result.v1'},json.loads((Path(__file__).resolve().parents[1]/'evidence/lifecycle-sdk-pass.json').read_text())]:
            with self.assertRaises(ValueError):verify(v)
    def test_forged_execution_attribution_even_with_new_hash(self):
        for change in [lambda v:v.update(provider_calls=1),lambda v:v.update(sdk_runtime_executed=False),lambda v:v['bridge'].update(sdk_cross_process_resume_tested=True),lambda v:v['bridge'].update(grant_origin='owner_approved'),lambda v:v.update(production_task_transition=True),lambda v:v['workflow'].update(GITHUB_RUN_ID='40457743047')]:
            v=format_fixture();change(v)
            with self.assertRaises(ValueError):verify(sign(v))
    def test_forged_result_and_journal(self):
        for change in [lambda v:v['bridge']['candidate'].update(output_sha256='0'*64),lambda v:v['bridge']['receipt'].update(handoff_hash='0'*64),lambda v:v['bridge']['events'][0].update(event='owner_confirmed'),lambda v:v['bridge']['sdk'].update(fixed_tool_effects=True),lambda v:v['bridge'].update(extra='authority'),lambda v:v['workflow'].update(extra='authority')]:
            v=format_fixture();change(v)
            with self.assertRaises(ValueError):verify(sign(v))
    def test_result_digest_required(self):
        v=format_fixture();v['result_sha256']='0'*64
        with self.assertRaises(ValueError):verify(v)
    def test_missing_sdk_blocks_instead_of_mock_pass(self):
        # CI already checks out sdk-source. This negative test must remove that
        # dependency explicitly rather than assuming the caller's SDK is absent.
        root=Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory()as directory:
            isolated=Path(directory)
            for name in ['ci','bridge','evidence']:
                shutil.copytree(root/name,isolated/name,ignore=shutil.ignore_patterns('__pycache__'))
            p=subprocess.run([sys.executable,'-I',str(isolated/'ci/run_bridge.py')],capture_output=True,text=True,timeout=5)
        self.assertEqual(p.returncode,78,p.stderr);v=json.loads(p.stdout);self.assertEqual(v['status'],'BLOCKED_SDK_SOURCE_UNAVAILABLE');self.assertIs(v['sdk_runtime_executed'],False)
    def test_prerequisite_exact_actual_lifecycle(self):
        import run_bridge
        run_bridge.prerequisite()
    def test_workflow_default_closed_exact_commit_and_no_auto_trigger(self):
        from check_bridge import verify_policy
        self.assertFalse(verify_policy()['third_job_authorized'])
    def test_new_workflow_rejects_budget_trigger_permission_and_owner_gate_changes(self):
        import shutil
        from check_bridge import verify_policy
        root=Path(__file__).resolve().parents[1]
        changes=[lambda w:w['permissions'].update(contents='write'),lambda w:w['on'].update(push={}),lambda w:w['jobs']['bridge-smoke'].update(**{'timeout-minutes':11}),lambda w:w['jobs']['bridge-smoke'].update(**{'runs-on':'self-hosted'}),lambda w:w['on']['workflow_dispatch']['inputs']['bridge_stage_confirmed'].update(default=True),lambda w:w['jobs']['bridge-smoke'].update(**{'if':w['jobs']['bridge-smoke']['if'].replace('github.sha == inputs.lab_commit','true')})]
        with tempfile.TemporaryDirectory()as directory:
            p=Path(directory)/'candidate';shutil.copytree(root,p,ignore=shutil.ignore_patterns('__pycache__'))
            f=p/'.github/workflows/bridge-offline.yml';original=json.loads(f.read_text())
            for change in changes:
                w=copy.deepcopy(original);change(w);f.write_text(json.dumps(w))
                with self.assertRaises(ValueError):verify_policy(p)

if __name__=='__main__':unittest.main()
