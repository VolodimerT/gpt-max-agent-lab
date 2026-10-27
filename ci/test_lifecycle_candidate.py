"""Stdlib-only candidate tests. No actual lifecycle SDK execution or CI run."""
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT=Path(__file__).resolve().parent
def load(name):
    s=importlib.util.spec_from_file_location(name,ROOT/(name+'.py'));m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
cases=load('lifecycle_cases');verifier=load('verify_lifecycle')

class Candidate(unittest.TestCase):
    @staticmethod
    def format_fixture():
        # This is verifier unit data, not an SDK execution or a real GitHub run.
        data={'format':'gptmax.lab.lifecycle-result.v1','status':'PASS_SDK_LIFECYCLE_SCRIPTED_MODEL','sdk_runtime_executed':True,'real_llm_executed':False,'provider_calls':0,'network_attempts':0,'production_task_transition':False,'project_id':'syn_project_lifecycle','task_id':'syn_task_lifecycle','source_revision':1,'sdk_commit':'0dc4cf152bff1f50bdc0e41f28808563406545b2','sdk_version':'0.24.0','load_method':'verified_source_checkout','prerequisite_run_id':'40419365384','prerequisite_result_file_sha256':'1ad118a0d563b9178ddfe6a055fbd4e44e4094811e3d47808dbcfcb67c5356ac','workflow':{'GITHUB_REPOSITORY':'VolodimerT/gpt-max-agent-lab','GITHUB_RUN_NUMBER':'2','GITHUB_RUN_ATTEMPT':'1','GITHUB_JOB':'sdk-smoke','GITHUB_RUN_ID':'999999999','GITHUB_SHA':'a'*40},'cases':{n:{'status':'PASS','sdk_path':n!='checkpoint_scope_binding'}for n in verifier.NAMES}}
        for n in ['approval_resume_roundtrip','approval_reject_resume']:data['cases'][n].update(serialized_roundtrip=True,cross_process_restart_tested=False,effect_count=1 if n=='approval_resume_roundtrip'else 0)
        for n in ['cancel_immediate','timeout_wait_for','cross_project_tool_denied','unknown_tool_denied']:data['cases'][n]['side_effects']=0
        data['cases']['cancel_immediate']['cancel_idempotent']=True;data['cases']['timeout_wait_for']['cleanup_observed']=True;data['cases']['cross_project_tool_denied']['scope_denials']=1;data['cases']['unknown_tool_denied']['unregistered_tool']=True
        return Candidate.sign(data)
    @staticmethod
    def sign(data):
        data={k:v for k,v in data.items()if k!='result_sha256'};data['result_sha256']=cases.digest(data);return data
    def test_complete_fixture_format_only(self):self.assertTrue(verifier.verify(self.format_fixture()))
    def test_forged_scope_and_attribution_even_with_digest(self):
        changes=[lambda r:r.update(provider_calls=1),lambda r:r.update(source_revision=True),lambda r:r.update(project_id='syn_other'),lambda r:r['workflow'].update(GITHUB_RUN_NUMBER='1'),lambda r:r['cases']['approval_reject_resume'].update(effect_count=1),lambda r:r['cases']['approval_resume_roundtrip'].update(cross_process_restart_tested=True),lambda r:r.update(extra_authority='self_granted')]
        for change in changes:
            r=self.format_fixture();change(r)
            with self.assertRaises(ValueError):verifier.verify(self.sign(r))
    def test_checkpoint_roundtrip(self):self.assertEqual(cases.unwrap(cases.checkpoint('synthetic')),'synthetic')
    def test_cross_project_even_with_recomputed_hash(self):
        c=cases.checkpoint('synthetic');c['project_id']='syn_other';c['record_hash']=cases.digest({k:v for k,v in c.items()if k!='record_hash'})
        with self.assertRaisesRegex(ValueError,'scope'):cases.unwrap(c)
    def test_integrity_and_extra_fields(self):
        for change in [{'state':'changed'},{'authority':'self_granted'}]:
            with self.assertRaises(ValueError):cases.unwrap({**cases.checkpoint('synthetic'),**change})
    def test_prerequisite_is_actual_smoke(self):
        r=json.loads((ROOT.parent/'evidence/first-sdk-smoke.json').read_text());self.assertEqual(r['workflow']['GITHUB_RUN_ID'],'40419365384');self.assertTrue(r['sdk_runtime_executed'])
    def test_missing_sdk_never_claims_lifecycle_pass(self):
        p=subprocess.run([sys.executable,'-I',str(ROOT/'run_lifecycle.py')],capture_output=True,text=True,timeout=5)
        self.assertEqual(p.returncode,78,p.stderr);r=json.loads(p.stdout);self.assertEqual(r['status'],'BLOCKED_SDK_SOURCE_UNAVAILABLE');self.assertFalse(r['sdk_runtime_executed'])
    def test_smoke_result_cannot_be_lifecycle_proof(self):
        r=json.loads((ROOT.parent/'evidence/first-sdk-smoke.json').read_text())
        with self.assertRaises(ValueError):verifier.verify(r)
    def test_no_empty_or_partial_pass(self):
        with self.assertRaises(ValueError):verifier.verify({'format':'gptmax.lab.lifecycle-result.v1','status':'PASS_SDK_LIFECYCLE_SCRIPTED_MODEL','sdk_runtime_executed':True})
    def test_second_stage_gate_is_default_closed(self):
        workflow=json.loads((ROOT.parent/'.github/workflows/sdk-offline.yml').read_text())
        self.assertIs(workflow['on']['workflow_dispatch']['inputs']['lifecycle_stage_confirmed']['default'],False)
        self.assertIn('github.run_number == 2',workflow['jobs']['sdk-smoke']['if'])
        self.assertIn('inputs.lifecycle_stage_confirmed == true',workflow['jobs']['sdk-smoke']['if'])

if __name__=='__main__':unittest.main()
