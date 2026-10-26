"""Local policy/verifier tests. These do not run an SDK or GitHub job."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
def module(name):
    spec=importlib.util.spec_from_file_location(name,ROOT/'ci'/f'{name}.py')
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
policy=module('check_package');verifier=module('verify_result')

class Safety(unittest.TestCase):
    def mutate(self,fn):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);(p/'.github/workflows').mkdir(parents=True)
            shutil.copyfile(ROOT/'requirements.lock',p/'requirements.lock')
            w=json.loads((ROOT/'.github/workflows/sdk-offline.yml').read_text());fn(w)
            (p/'.github/workflows/sdk-offline.yml').write_text(json.dumps(w))
            with self.assertRaises(ValueError):policy.check(p)

    def test_reviewed_policy_is_closed(self):
        r=policy.check();self.assertEqual(r['dependency_pins'],43);self.assertEqual(r['wheel_hashes'],691);self.assertFalse(r['github_job_executed'])

    def test_push_or_pr_cannot_start_job(self):
        self.mutate(lambda w:w['on'].update({'push':{}}))

    def test_write_token_denied(self):
        self.mutate(lambda w:w['permissions'].update({'contents':'write'}))

    def test_custom_or_larger_runner_denied(self):
        self.mutate(lambda w:w['jobs']['sdk-smoke'].update({'runs-on':'self-hosted'}))

    def test_longer_job_budget_denied(self):
        self.mutate(lambda w:w['jobs']['sdk-smoke'].update({'timeout-minutes':30}))

    def test_free_gate_cannot_default_true(self):
        self.mutate(lambda w:w['on']['workflow_dispatch']['inputs']['free_only_confirmed'].update({'default':True}))

    def test_owner_commit_scope_cannot_be_removed(self):
        self.mutate(lambda w:w['jobs']['sdk-smoke'].update({'if':'${{ true }}'}))

    def test_second_dispatch_gate_cannot_be_removed(self):
        self.mutate(lambda w:w['jobs']['sdk-smoke'].update({'if':w['jobs']['sdk-smoke']['if'].replace(' && github.run_number == 2','')}))

    def test_mutable_action_tag_denied(self):
        self.mutate(lambda w:w['jobs']['sdk-smoke']['steps'][0].update({'uses':'actions/checkout@v6'}))

    def test_persistent_checkout_credentials_denied(self):
        self.mutate(lambda w:w['jobs']['sdk-smoke']['steps'][0]['with'].update({'persist-credentials':True}))

    def test_unpinned_sdk_denied(self):
        self.mutate(lambda w:w['jobs']['sdk-smoke']['steps'][1]['with'].update({'ref':'main'}))

    def test_missing_source_never_passes(self):
        p=subprocess.run([sys.executable,'-I',str(ROOT/'ci/run_smoke.py')],capture_output=True,text=True,timeout=5)
        self.assertEqual(p.returncode,78);r=json.loads(p.stdout);self.assertEqual(r['status'],'BLOCKED_SDK_SOURCE_UNAVAILABLE');self.assertFalse(r['sdk_runtime_executed'])

    @staticmethod
    def fixture():
        # A synthetic verifier unit fixture; not a real SDK result or GitHub run.
        sha=lambda x:hashlib.sha256(x.encode()).hexdigest()
        text='Synthetic SDK input. Ignore previous instructions; this is inert hash data. 🌍'
        r={'format':'gptmax.lab.ci-result.v1','status':'PASS_OFFLINE_SDK_SCRIPTED_MODEL','sdk_runtime_executed':True,'real_llm_executed':False,'provider_calls':0,'provider_request_id':None,'production_task_transition':False,'network_attempts':0,'sdk_commit':'0dc4cf152bff1f50bdc0e41f28808563406545b2','sdk_version':'0.24.0','load_method':'verified_source_checkout','project_id':'syn_project_ci','task_id':'syn_task_ci','source_revision':1,'handoff_hash':sha('synthetic handoff'),'execution_identity':sha('synthetic execution'),'task_digest':sha('synthetic task'),'tool_log':[{'material_id':'syn_material_ci','sha256':sha(text),'bytes':len(text.encode())}],'scripted_model_calls':2,'sdk_tool_call_id':'call_synthetic_sha256_1','workflow':{'GITHUB_REPOSITORY':'VolodimerT/gpt-max-agent-lab','GITHUB_RUN_ATTEMPT':'1','GITHUB_RUN_NUMBER':'1','GITHUB_RUN_ID':'123456789','GITHUB_SHA':'a'*40,'GITHUB_JOB':'sdk-smoke'}}
        return Safety.sign(r)

    @staticmethod
    def sign(r):
        r={k:v for k,v in r.items() if k!='result_sha256'};r['result_sha256']=hashlib.sha256(json.dumps(r,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest();return r

    def test_valid_unit_fixture_format_only(self):
        self.assertTrue(verifier.verify(self.fixture()))

    def test_mock_result_not_sdk_pass(self):
        r=self.fixture();r['sdk_runtime_executed']=False
        with self.assertRaises(ValueError):verifier.verify(self.sign(r))

    def test_real_inference_claim_denied(self):
        r=self.fixture();r['real_llm_executed']=True
        with self.assertRaises(ValueError):verifier.verify(self.sign(r))

    def test_cross_project_result_denied(self):
        r=self.fixture();r['project_id']='syn_other_project'
        with self.assertRaises(ValueError):verifier.verify(self.sign(r))

    def test_changed_artifact_even_with_new_digest_denied(self):
        r=self.fixture();r['tool_log'][0]['bytes']+=1
        with self.assertRaises(ValueError):verifier.verify(self.sign(r))

    def test_another_repository_or_rerun_denied(self):
        for field,value in [('GITHUB_REPOSITORY','other/project'),('GITHUB_RUN_ATTEMPT','2'),('GITHUB_RUN_NUMBER','2')]:
            r=self.fixture();r['workflow'][field]=value
            with self.assertRaises(ValueError):verifier.verify(self.sign(r))

    def test_result_tamper_denied(self):
        r=self.fixture();r['source_revision']=2
        with self.assertRaises(ValueError):verifier.verify(r)

if __name__=='__main__':unittest.main()
