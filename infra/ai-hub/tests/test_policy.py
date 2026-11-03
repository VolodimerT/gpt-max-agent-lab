import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from hub.policy import authenticate, provider_call, admit_goal, fresh, binding, adapter_pin
from a1.contracts import Denied, engine_pin

class PolicyTests(unittest.TestCase):
    def test_no_profile_promotion(self):
        for profile in ['live','production','SYNTHETIC_LAB ',None]:
            with self.assertRaises(Denied):admit_goal({'goal':'Review repository','profile':profile})
    def test_embedded_and_encoded_credentials_denied_before_admission(self):
        import base64
        from urllib.parse import quote
        value='id_'+'AKIA'+'X'*16
        for s in [value,'prefix'+value+'suffix',base64.b64encode(value.encode()).decode(),quote(value), '-----BEGIN PRIVATE KEY-----']:
            with self.subTest(scheme=s[:4]),self.assertRaises(Denied):admit_goal({'goal':s,'profile':'SYNTHETIC_LAB'})
    def test_large_input_is_limit_not_secret(self):
        with self.assertRaisesRegex(Denied,'goal_limit'):admit_goal({'goal':'a'*2049,'profile':'SYNTHETIC_LAB'})
    def test_providers_and_budget_fail_closed(self):
        for p in ['openai','anthropic']:
            with self.assertRaisesRegex(Denied,'not_connected'):provider_call(p)
            with self.assertRaisesRegex(Denied,'budget_exceeded'):provider_call(p,cost_microusd=1)
        with self.assertRaisesRegex(Denied,'not_allowlisted'):provider_call('arbitrary-url')
        with self.assertRaisesRegex(Denied,'invalid_budget'):provider_call('openai',cost_microusd=-1)
    def test_host_token_revocation_and_project_acl(self):
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)/'auth.json'
            principal={'actor':'owner','projects':['p'],'token_sha256':hashlib.sha256(b'lab-test').hexdigest()}
            p.write_text(json.dumps({'principals':[principal]}))
            self.assertEqual(authenticate('Bearer lab-test',p,'p'),'owner')
            with self.assertRaisesRegex(Denied,'project_forbidden'):authenticate('Bearer lab-test',p,'other')
            p.write_text('{"principals":[]}')
            with self.assertRaisesRegex(Denied,'unauthorized'):authenticate('Bearer lab-test',p,'p')
    def test_source_and_intent_binding(self):
        job={'id':'a'*32,'actor':'owner','project':'p','goal':'Review repository','plan':{},'source_pin':engine_pin(),'adapter_pin':adapter_pin()}
        job['binding']=binding(job);fresh(job)
        job['goal']='Review another repository'
        with self.assertRaisesRegex(Denied,'binding_changed'):fresh(job)
        job['source_pin']='0'*64
        with self.assertRaisesRegex(Denied,'source_drift'):fresh(job)

if __name__=='__main__':unittest.main()
