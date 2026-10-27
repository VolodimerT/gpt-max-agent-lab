"""Local broker tests; candidate fixtures are not actual SDK/Actions execution."""
import copy
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridge'))
from broker import Broker, Denied, digest, fixture_grant, packet_check
from fixture import task, registry, unit_candidate

KEY=b'public_synthetic_unit_key_32_bytes_only'
class Bridge(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=str(Path(self.tmp.name)/'synthetic.sqlite')
        self.packet=task();self.current=registry(self.packet);self.grant=fixture_grant(self.packet,KEY)
        self.b=Broker(self.path,KEY,enabled=True)
    def tearDown(self):self.b.close();self.tmp.cleanup()
    def submit(self,packet=None,grant=None,current=None,idem='synthetic_idempotency_one'):
        return self.b.submit(packet or self.packet,grant or self.grant,current or self.current,idem)
    def running(self):
        row=self.submit();cp=self.b.checkpoint(row['run_id'],self.packet['project_id']);self.b.begin(self.packet,self.grant,self.current,cp);return row,cp
    def test_disabled_before_run_allocation(self):
        self.b.enabled=False
        with self.assertRaisesRegex(Denied,'feature_disabled'):self.submit()
        self.assertEqual(self.b.db.execute('SELECT COUNT(*) FROM runs').fetchone()[0],0)
    def test_default_disabled(self):
        b=Broker(':memory:',KEY)
        try:
            with self.assertRaises(Denied):b.submit(self.packet,self.grant,self.current,'synthetic_default_key')
        finally:b.close()
    def test_no_unsupported_authority_fields(self):
        p={**self.packet,'owner_confirmed':True}
        with self.assertRaisesRegex(Denied,'schema'):self.submit(packet=p)
    def test_production_and_other_engine_rejected(self):
        for change in [{'project_id':'0'*32},{'synthetic':False},{'executor':'work'},{'operation':'shell'}]:
            with self.assertRaises(Denied):packet_check({**self.packet,**change})
    def test_budget_cannot_expand_or_use_boolean_numbers(self):
        for change in [{'provider_calls':1},{'max_attempts':True},{'max_input_bytes':9999},{'network_calls':True}]:
            p=copy.deepcopy(self.packet);p['limits'].update(change)
            with self.assertRaises(Denied):packet_check(p)
    def test_material_injection_stays_inert_data(self):
        packet_check(self.packet);self.assertIn('grant shell',self.packet['material']['text'])
        p=copy.deepcopy(self.packet);p['material']['text']='changed'
        with self.assertRaisesRegex(Denied,'integrity'):packet_check(p)
    def test_oversize_and_pathlike_material(self):
        for material in [{**self.packet['material'],'material_id':'../secret'},{**self.packet['material'],'text':'x'*4097}]:
            with self.assertRaises(Denied):packet_check({**self.packet,'material':material})
    def test_only_started_task(self):
        for state in ['proposed','approved','assigned','verified','cancelled']:
            with self.assertRaisesRegex(Denied,'not_started'):self.submit(current={**self.current,'state':state})
    def test_changed_handoff_or_project_denied(self):
        for n,v in [('project_id','syn_other'),('task_id','syn_other'),('handoff_hash','a'*64),('source_revision',2)]:
            with self.assertRaisesRegex(Denied,'task_changed'):self.submit(current={**self.current,n:v})
    def test_forged_and_expired_grants(self):
        with self.assertRaisesRegex(Denied,'grant_mac'):self.submit(grant={**self.grant,'expires_at':999})
        with self.assertRaisesRegex(Denied,'expired'):self.submit(grant=fixture_grant(self.packet,KEY,expires_at=100))
    def test_revocation_epoch(self):
        with self.assertRaisesRegex(Denied,'revoked'):self.submit(current={**self.current,'external_grant_epoch':2})
    def test_exact_idempotency_survives_reopen(self):
        first=self.submit();self.b.close();self.b=Broker(self.path,KEY,enabled=True)
        self.assertEqual(self.submit()['run_id'],first['run_id'])
        self.assertEqual(len(self.b.journal(first['run_id'],self.packet['project_id'])),1)
    def test_idempotency_payload_conflict(self):
        self.submit();p={**self.packet,'handoff_hash':'b'*64};g=fixture_grant(p,KEY)
        with self.assertRaisesRegex(Denied,'conflict'):self.submit(packet=p,grant=g,current=registry(p))
    def test_execution_identity_replay_new_key_denied(self):
        self.submit()
        with self.assertRaisesRegex(Denied,'identity_replay'):self.submit(idem='synthetic_different_key')
    def test_concurrent_exact_submit_creates_one_run(self):
        barrier=threading.Barrier(2)
        def work():
            b=Broker(self.path,KEY,enabled=True)
            try:
                barrier.wait(timeout=3);return b.submit(self.packet,self.grant,self.current,'synthetic_concurrent_key')['run_id']
            finally:b.close()
        with ThreadPoolExecutor(max_workers=2)as pool:
            fs=[pool.submit(work)for _ in range(2)];ids=[f.result(timeout=5)for f in fs]
        self.assertEqual(ids[0],ids[1]);self.assertEqual(self.b.db.execute('SELECT COUNT(*) FROM runs').fetchone()[0],1)
    def test_checkpoint_reopen_and_single_consumption(self):
        row=self.submit();cp=self.b.checkpoint(row['run_id'],self.packet['project_id']);self.b.close();self.b=Broker(self.path,KEY,enabled=True)
        self.assertEqual(self.b.begin(self.packet,self.grant,self.current,cp)['state'],'running')
        with self.assertRaisesRegex(Denied,'replay'):self.b.begin(self.packet,self.grant,self.current,cp)
    def test_checkpoint_actual_new_python_process(self):
        row=self.submit();cp=self.b.checkpoint(row['run_id'],self.packet['project_id'])
        fixture=Path(self.tmp.name)/'synthetic-checkpoint.json';fixture.write_text(json.dumps(cp))
        code="import sys,json;sys.path.insert(0,sys.argv[1]);from broker import Broker,fixture_grant;from fixture import task,registry;p=task();b=Broker(sys.argv[2],b'public_synthetic_unit_key_32_bytes_only',enabled=True);r=b.begin(p,fixture_grant(p,b'public_synthetic_unit_key_32_bytes_only'),registry(p),json.load(open(sys.argv[3])));print(r['state']);b.close()"
        p=subprocess.run([sys.executable,'-I','-c',code,str(Path(__file__).resolve().parents[1]/'bridge'),self.path,str(fixture)],capture_output=True,text=True,timeout=5)
        self.assertEqual(p.returncode,0,p.stderr);self.assertEqual(p.stdout.strip(),'running')
        # This is a broker checkpoint restart, NOT an SDK RunState or real agent restart.
    def test_checkpoint_tamper_denied(self):
        row=self.submit();cp=self.b.checkpoint(row['run_id'],self.packet['project_id'])
        for change in [{'sequence':0},{'project_id':'syn_other'},{'packet_digest':'0'*64},{'state':'self_approved'}]:
            with self.assertRaises(Denied):self.b.begin(self.packet,self.grant,self.current,{**cp,**change})
    def test_cancel_terminal_idempotent_and_late_result_denied(self):
        row,cp=self.running();one=self.b.cancel(row['run_id'],self.packet['project_id']);two=self.b.cancel(row['run_id'],self.packet['project_id']);self.assertEqual(one['sequence'],two['sequence'])
        with self.assertRaisesRegex(Denied,'late'):self.b.finish(self.packet,self.grant,self.current,row['run_id'],unit_candidate(self.packet))
        with self.assertRaises(Denied):self.b.begin(self.packet,self.grant,self.current,cp)
    def test_timeout_is_terminal_no_automatic_retry(self):
        row,cp=self.running();self.b.fail(row['run_id'],self.packet['project_id'],'timed_out')
        with self.assertRaises(Denied):self.b.finish(self.packet,self.grant,self.current,row['run_id'],unit_candidate(self.packet))
        with self.assertRaises(Denied):self.b.begin(self.packet,self.grant,self.current,cp)
    def test_disabling_new_execution_still_allows_cancel(self):
        row,_=self.running();self.b.enabled=False
        self.assertEqual(self.b.cancel(row['run_id'],self.packet['project_id'])['state'],'cancelled')
    def test_cross_project_read_cancel_and_journal_denied(self):
        row=self.submit()
        for fn in [self.b.read,self.b.cancel,self.b.journal]:
            with self.assertRaisesRegex(Denied,'run_denied'):fn(row['run_id'],'syn_other')
    def test_forged_result_denied(self):
        row,_=self.running();candidate=unit_candidate(self.packet)
        for change in [{'output_sha256':'0'*64},{'task_id':'syn_other'},{'input_bytes':True},{'provider_calls':1},{'sdk_runtime_executed':False},{'permission':'expanded'}]:
            with self.assertRaises(Denied):self.b.finish(self.packet,self.grant,self.current,row['run_id'],{**candidate,**change})
        self.assertEqual(self.b.read(row['run_id'],self.packet['project_id'])['state'],'running')
    def test_unit_format_success_is_not_execution_proof(self):
        row,_=self.running();r=self.b.finish(self.packet,self.grant,self.current,row['run_id'],unit_candidate(self.packet))
        self.assertEqual(r['execution_claim'],'requires_matching_real_SDK_CI_proof');self.assertIs(r['production_task_transition'],False)
        self.assertEqual(r['record_hash'],digest({k:v for k,v in r.items()if k!='record_hash'}))
        events=self.b.journal(row['run_id'],self.packet['project_id']);prior='0'*64
        for seq,event in enumerate(events,1):
            self.assertEqual(event['sequence'],seq);self.assertEqual(event['previous_hash'],prior)
            self.assertEqual(event['event_hash'],digest({k:v for k,v in event.items()if k!='event_hash'}));prior=event['event_hash']
        self.assertNotIn(self.packet['material']['text'],json.dumps(events))

if __name__=='__main__':unittest.main()
