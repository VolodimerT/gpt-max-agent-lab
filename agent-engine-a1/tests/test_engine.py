from __future__ import annotations
import copy
import json
import os
import shutil
import signal
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from a1.contracts import Denied, IntegrityError, Limits, SourceError, State, canonical, digest, safe, sha, plan_from
from a1.runtime import Runtime
from a1.tools import SPECS, GitHubReadOnly, atomic_json, read_confined
from a1.verifier import verify
from a1.artifacts import export,verify_export
from a1.sdk import status

PROJECT=Path(__file__).resolve().parents[1]
GOAL='Analyze GitHub repository PR and CI and report evidence'

class EngineTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        self.project=self.root/'project';shutil.copytree(PROJECT/'fixtures',self.project/'fixtures')
        self.runtimes=[]
    def tearDown(self):
        for rt in self.runtimes:rt.close()
        self.temp.cleanup()
    def rt(self,name='case',**kw):
        rt=Runtime(self.project,self.root/name/'run',self.root/name/'anchors',**kw);self.runtimes.append(rt);return rt
    def complete(self,name='case'):
        rt=self.rt(name);rt.create(GOAL);state=rt.run();self.assertEqual(state['state'],'COMPLETED');return rt,state
    def test_complete_actual_calls_and_report(self):
        rt,state=self.complete();self.assertEqual(len(rt.tools.calls),9)
        self.assertEqual(state['verification']['actual_calls'],9)
        self.assertEqual([x['operation'] for x in rt.tools.calls][-2:],['evidence.write','tasks.set'])
        report=json.loads(next((rt.store.root/'reports').glob('*.json')).read_text())['report']
        self.assertEqual(report['goal'],GOAL);self.assertEqual(len(report['pr_findings']),3)
        self.assertTrue(all(not p['ci_verified'] for p in report['pr_findings']))
    def test_replan_changes_dag_and_retains_failed_evidence(self):
        rt=self.rt(faults=['github.ci']);rt.create(GOAL);state=rt.run()
        self.assertEqual(state['state'],'COMPLETED');self.assertEqual(state['plan']['version'],2)
        ci=next(s for s in state['plan']['steps'] if s['id']=='ci');self.assertEqual(ci['status'],'superseded')
        self.assertEqual(state['usage']['calls'],10);self.assertIn('Actions details',state['verification']['unverified'][0])
    def test_no_fallback_for_unrelated_failure(self):
        rt=self.rt(faults=['github.prs']);rt.create(GOAL);state=rt.run()
        self.assertEqual(state['state'],'FAILED');self.assertEqual(state['plan']['version'],1)
        self.assertFalse(any(x['operation']=='evidence.write' for x in rt.tools.calls))
    def test_unregistered_denied_without_tool(self):
        rt=self.rt();rt.create(GOAL);state=rt.deny_proposal('shell.exec')
        self.assertEqual(state['state'],'BLOCKED');self.assertEqual(state['usage']['calls'],0);rt.store.check()
    def test_per_operation_permission_denial(self):
        rt=self.rt();rt.create(GOAL,permissions=['memory:read']);state=rt.run()
        self.assertEqual(state['state'],'BLOCKED');self.assertEqual(len(rt.tools.calls),1)
    def test_revocation_and_approval_resume(self):
        rt=self.rt();state=rt.create(GOAL);perms=state['authority']['permissions']
        atomic_json(rt.store.anchors/'grants.json',{'permissions':[]})
        self.assertEqual(rt.run()['state'],'WAITING_APPROVAL');self.assertEqual(len(rt.tools.calls),0)
        atomic_json(rt.store.anchors/'grants.json',{'permissions':perms})
        self.assertEqual(rt.run()['state'],'COMPLETED')
    def test_no_permission_expansion_from_grants(self):
        rt=self.rt();rt.create(GOAL,permissions=['memory:read'])
        atomic_json(rt.store.anchors/'grants.json',{'permissions':[s.permission for s in SPECS.values()]})
        self.assertEqual(rt.run()['state'],'BLOCKED')
    def test_unsupported_goal(self):
        for goal in ['Make coffee','Analyze repository then deploy','Analyze other/repo PR']:
            with self.subTest(goal=goal):
                rt=self.rt(str(len(self.runtimes)));state=rt.create(goal)
                self.assertEqual(state['state'],'BLOCKED');self.assertEqual(state['usage']['calls'],0)
    def test_russian_goal(self):
        rt=self.rt();rt.create('Проанализируй репозиторий и подготовь отчёт о PR и CI');self.assertEqual(rt.run()['state'],'COMPLETED')
    def test_call_budget(self):
        rt=self.rt();rt.create(GOAL,limits=Limits(calls=2));state=rt.run()
        self.assertEqual(state['reason'],'budget_calls');self.assertEqual(state['usage']['calls'],2)
    def test_time_budget(self):
        rt=self.rt();rt.create(GOAL,limits=Limits(seconds=0));state=rt.run()
        self.assertEqual(state['reason'],'budget_seconds');self.assertEqual(state['usage']['calls'],0)
    def test_context_budget(self):
        rt=self.rt();rt.create(GOAL,limits=Limits(context_bytes=1));state=rt.run()
        self.assertEqual(state['reason'],'budget_context_bytes');self.assertEqual(state['usage']['calls'],0)
    def test_cost_budget(self):
        rt=self.rt();rt.create(GOAL)
        with patch.dict(SPECS,{'memory.read':replace(SPECS['memory.read'],cost_microusd=1)}):state=rt.run()
        self.assertEqual(state['reason'],'budget_cost_microusd');self.assertEqual(state['usage']['calls'],0)
    def test_tool_timeout(self):
        rt=self.rt();rt.create(GOAL,limits=Limits(seconds=.03));tools=rt._tools(rt.store.check());original=tools.invoke
        def slow(*args):time.sleep(.2);return original(*args)
        with patch.object(tools,'invoke',slow):state=rt.run()
        self.assertEqual(state['state'],'FAILED');self.assertEqual(state['usage']['calls'],1)
    def test_completed_not_rerun(self):
        rt,state=self.complete();before=len(rt.tools.calls);self.assertEqual(rt.run(),state);self.assertEqual(len(rt.tools.calls),before)
    def test_cancel_before_run(self):
        rt=self.rt();rt.create(GOAL);self.assertEqual(rt.cancel()['state'],'CANCELLED');self.assertEqual(rt.run()['usage']['calls'],0)
    def test_cancel_host_request_between_steps(self):
        rt=self.rt();rt.create(GOAL);atomic_json(rt.store.root/'cancel.request',{'cancel':True});self.assertEqual(rt.run()['state'],'CANCELLED')
    def test_version_conflict(self):
        rt=self.rt();state=rt.create(GOAL);tools=rt._tools(state)
        tools.effects.execute("UPDATE task SET revision=9")
        # Read current version and CAS against it rather than overwriting a stale task.
        result=rt.run();self.assertEqual(result['state'],'COMPLETED')
        self.assertEqual(result['plan']['steps'][-1]['observation']['output']['revision'],10)
    def test_status_changed_after_read_denied(self):
        def hook(event,state):
            if event=='tool_observation' and state['plan']['steps'][1]['status']=='done' and state['plan']['steps'][2]['status']=='pending':
                rt.tools.effects.execute('UPDATE task SET revision=5')
        rt=self.rt(hook=hook);rt.create(GOAL);result=rt.run();self.assertEqual(result['state'],'BLOCKED');self.assertEqual(result['reason'],'task_version_conflict')
    def test_idempotency_and_conflict(self):
        rt=self.rt();tools=rt._tools(rt.create(GOAL));args={'status':'analyzed','expected_revision':1}
        a=tools.invoke('tasks.set',args,'abc');b=tools.invoke('tasks.set',args,'abc');self.assertEqual(a,b)
        with self.assertRaises(Denied):tools.invoke('tasks.set',{'status':'analyzed','expected_revision':2},'abc')
        self.assertEqual(tools.effects.execute('SELECT count(*) FROM receipts').fetchone()[0],1)
    def test_input_and_output_contracts(self):
        rt=self.rt();tools=rt._tools(rt.create(GOAL))
        with self.assertRaises(Denied):tools.invoke('file.read',{'path':1},'x')
        tools.fixture['memory']={'wrong':1}
        with self.assertRaises(Denied):tools.invoke('memory.read',{},'x')
    def test_file_scope_and_symlinks(self):
        for path in ('../outside','/etc/passwd','fixtures/../../outside'):
            with self.subTest(path=path),self.assertRaises(Denied):read_confined(self.project,path)
        (self.project/'fixtures/link').symlink_to('/etc/passwd')
        with self.assertRaises(Denied):read_confined(self.project,'fixtures/link')
        (self.project/'escape').symlink_to('/etc',target_is_directory=True)
        with self.assertRaises(Denied):read_confined(self.project,'escape/passwd')
    def test_scope_change_checkpoint_detected(self):
        rt=self.rt();rt.create(GOAL);state=rt.store.load();state['authority']['permissions'].append('shell:exec')
        rt.store.db.execute('UPDATE head SET snapshot=?',(canonical(state),))
        with self.assertRaises(IntegrityError):rt.run()
    def test_plan_cycle(self):
        rt=self.rt();state=rt.create(GOAL);plan=plan_from(state['plan']);plan.steps[0].depends_on=['task']
        with self.assertRaises(Denied):plan.validate(SPECS)
    def test_source_mutation_blocks_resume(self):
        rt=self.rt();rt.create(GOAL);(self.project/'fixtures/project.txt').write_text('changed')
        with self.assertRaises(IntegrityError):rt.run()
    def test_journal_tampering(self):
        rt,state=self.complete();rt.store.db.execute("UPDATE events SET hash=? WHERE seq=3",('0'*64,))
        self.assertEqual(verify(rt.store,self.project)['verdict'],'NOT_VERIFIED')
    def test_missing_anchor_fails_closed(self):
        rt,state=self.complete();rt.store.anchor_path.unlink();self.assertEqual(verify(rt.store,self.project)['reason'],'external_anchor_missing')
    def test_anchor_inside_storage_denied(self):
        with self.assertRaises(IntegrityError):Runtime(self.project,self.root/'bad',self.root/'bad/anchors')
    def test_report_tampering(self):
        rt,state=self.complete();p=next((rt.store.root/'reports').glob('*.json'));p.write_text('{}')
        self.assertEqual(verify(rt.store,self.project)['reason'],'evidence_hash')
    def test_no_verified_before_execution(self):
        rt=self.rt();rt.create(GOAL);self.assertEqual(verify(rt.store,self.project)['reason'],'task_not_ready')
    def test_export_verified_and_checkpoint_tamper(self):
        rt,state=self.complete();target=self.root/'export';export(rt,target)
        self.assertEqual(verify_export(target,rt.store.anchors,self.project)['verdict'],'VERIFIED')
        state['goal']='tampered';atomic_json(target/'checkpoint.json',state)
        self.assertEqual(verify_export(target,rt.store.anchors,self.project)['verdict'],'NOT_VERIFIED')
    def test_receipt_export_tampering(self):
        rt,state=self.complete();target=self.root/'export';export(rt,target)
        data=json.loads((target/'effects.json').read_text());data['receipts']=[];atomic_json(target/'effects.json',data)
        self.assertEqual(verify_export(target,rt.store.anchors,self.project)['verdict'],'NOT_VERIFIED')
    def test_secret_redaction(self):
        secret='ghp_'+'x'*32
        value=safe({'authorization':'Bearer private','url':'https://example.com/path?token=private','text':secret})
        self.assertNotIn(secret,canonical(value));self.assertNotIn('token=',canonical(value));self.assertEqual(value['authorization'],'[REDACTED]')
        rt=self.rt()
        with self.assertRaises(Denied):rt.create('Analyze GitHub repository '+secret)
    def test_secret_output_never_persisted(self):
        rt=self.rt();state=rt.create(GOAL);rt._tools(state).fixture['memory']['context']='sk-proj-'+'x'*32
        result=rt.run();self.assertEqual(result['state'],'BLOCKED')
        self.assertNotIn('sk-proj-',str(rt.store.events()))
    def test_double_executor_lock(self):
        rt=self.rt();rt.create(GOAL);second=self.rt()
        with rt.store.lock(),self.assertRaises(IntegrityError):second.run()
    def test_sdk_not_run_truthful(self):
        self.assertEqual(status()['status'],'SDK_NOT_RUN');self.assertEqual(status()['sdk_calls'],[])
    def test_live_adapter_requires_explicit_setup(self):
        with self.assertRaises(Denied):GitHubReadOnly('other/repo','synthetic',confirmed_read_only=True)
        with self.assertRaises(Denied):GitHubReadOnly('VolodimerT/gpt-max-agent-lab','synthetic')
        adapter=GitHubReadOnly('VolodimerT/gpt-max-agent-lab','synthetic',confirmed_read_only=True)
        with self.assertRaises(Denied):adapter.get('issues/1/comments')

    def test_typed_output_rejects_wrong_nested_values(self):
        rt=self.rt();tools=rt._tools(rt.create(GOAL));tools.fixture['prs']['items'][0]['draft']='true'
        with self.assertRaises(Denied):tools.invoke('github.prs',{'repository':'VolodimerT/gpt-max-agent-lab'},'x')

    def test_evidence_symlink_does_not_escape(self):
        rt=self.rt();tools=rt._tools(rt.create(GOAL));outside=self.root/'outside';outside.mkdir()
        (rt.store.root/'reports').symlink_to(outside,target_is_directory=True)
        with self.assertRaises(Denied):tools.invoke('evidence.write',{'report':{}},'x')
        self.assertEqual(list(outside.iterdir()),[])

    def test_scope_hash_cannot_be_extended_by_planner(self):
        rt=self.rt();state=rt.create(GOAL);step=plan_from(state['plan']).steps[0]
        state['plan']['scope_hash']='0'*64
        with self.assertRaises(Denied):rt._authorize(state,step)

    def test_full_transcript_rehash_without_anchor_denied(self):
        rt,state=self.complete();rows=rt.store.events();previous='0'*64
        for row in rows:
            body=json.loads(row['body'])
            if body['event']=='tool_observation' and body['data']['operation']=='memory.read':body['data']['output']['context']='forged'
            body['previous']=previous;previous=digest(body)
            rt.store.db.execute('UPDATE events SET body=?,hash=? WHERE seq=?',(canonical(body),previous,row['seq']))
        self.assertEqual(verify(rt.store,self.project)['reason'],'external_anchor_mismatch')

    def test_rollback_database_without_anchor_denied(self):
        rt=self.rt();rt.create(GOAL);backup=self.root/'old.sqlite';db=sqlite3.connect(backup);rt.store.db.backup(db);db.close()
        rt.run();old=sqlite3.connect(backup);old.backup(rt.store.db);old.close()
        self.assertEqual(verify(rt.store,self.project)['reason'],'external_anchor_mismatch')


    def test_targeted_pr_goal_selects_subset_of_tools(self):
        rt=self.rt();rt.create('Review repository PR #11 only');state=rt.run()
        self.assertEqual(state['state'],'COMPLETED')
        operations=[x['operation'] for x in rt.tools.calls]
        self.assertNotIn('github.ci',operations);self.assertNotIn('github.commits',operations)
        report=json.loads(next((rt.store.root/'reports').glob('*.json')).read_text())['report']
        self.assertEqual([p['number'] for p in report['pull_requests']],[11])
    def test_commits_goal_selects_commits_without_prs(self):
        rt=self.rt();rt.create('Analyze repository commits');state=rt.run()
        self.assertEqual(state['state'],'COMPLETED')
        self.assertNotIn('github.prs',[x['operation'] for x in rt.tools.calls])
    def test_requested_pr_missing_blocks_without_writing_report(self):
        rt=self.rt();rt.create('Analyze repository PR #999');state=rt.run()
        self.assertEqual(state['state'],'BLOCKED');self.assertEqual(state['reason'],'requested_pr_data_missing')
        self.assertFalse(any(x['operation']=='evidence.write' for x in rt.tools.calls))


    def test_write_output_contract_fault_is_indeterminate(self):
        rt=self.rt();state=rt.create(GOAL);tools=rt._tools(state);original=tools.invoke
        def broken(operation,args,call_id):
            output=original(operation,args,call_id)
            if operation=='evidence.write':raise Denied('output_contract')
            return output
        with patch.object(tools,'invoke',broken):state=rt.run()
        self.assertEqual(state['state'],'INDETERMINATE');self.assertIsNotNone(state['inflight'])
        self.assertEqual(len(list((rt.store.root/'reports').glob('*.json'))),1)
        self.assertEqual(rt.run()['state'],'INDETERMINATE')
        rt.manual_resume(state['inflight']['call_id'],'accept_local_receipt')
        self.assertEqual(rt.run()['state'],'COMPLETED')

class ProcessTests(unittest.TestCase):
    def setUp(self):self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
    def tearDown(self):self.tmp.cleanup()
    def crash(self,mode):
        result=subprocess.run([sys.executable,'-m','a1.crash_worker',str(self.root),mode],capture_output=True,text=True,cwd=PROJECT,timeout=20)
        self.assertEqual(result.returncode,87,result.stderr);return result
    def run_new_process(self):
        return subprocess.run([sys.executable,'-m','a1','resume','--run-dir',str(self.root/'run'),'--anchors',str(self.root/'anchors')],capture_output=True,text=True,cwd=PROJECT,timeout=20)
    def test_crash_after_completed_effect_no_duplicate(self):
        self.crash('after_report');result=self.run_new_process();self.assertEqual(result.returncode,0,result.stderr)
        state=json.loads(result.stdout);self.assertEqual(state['usage']['calls'],9)
        self.assertEqual(len(list((self.root/'run/reports').glob('*.json'))),1)
        again=self.run_new_process();self.assertEqual(json.loads(again.stdout)['usage']['calls'],9)
    def test_unknown_report_requires_manual_resume(self):
        self.crash('unknown_report');result=self.run_new_process();self.assertEqual(result.returncode,5,result.stderr)
        state=json.loads(result.stdout);self.assertEqual(state['state'],'INDETERMINATE');self.assertEqual(state['usage']['calls'],8)
        rt=Runtime(PROJECT,self.root/'run',self.root/'anchors')
        try:
            self.assertEqual(rt.run()['state'],'INDETERMINATE')
            with self.assertRaises(Denied):rt.manual_resume('wrong','accept_local_receipt')
            rt.manual_resume(state['inflight']['call_id'],'accept_local_receipt');res=rt.run();self.assertEqual(res['state'],'COMPLETED')
            self.assertEqual(res['usage']['calls'],9);self.assertEqual(len(list((self.root/'run/reports').glob('*.json'))),1)
        finally:rt.close()
    def test_unknown_status_reconcile_without_second_write(self):
        self.crash('unknown_status');result=self.run_new_process();self.assertEqual(result.returncode,5)
        state=json.loads(result.stdout);rt=Runtime(PROJECT,self.root/'run',self.root/'anchors')
        try:
            rt.manual_resume(state['inflight']['call_id'],'accept_local_receipt');result=rt.run();self.assertEqual(result['state'],'COMPLETED')
            self.assertEqual(result['usage']['calls'],9)
            self.assertEqual(rt.tools.effects.execute('SELECT revision FROM task').fetchone()[0],2)
        finally:rt.close()
    def test_crash_read_intent_can_retry_only_unfinished_read(self):
        self.crash('read_intent');result=self.run_new_process();self.assertEqual(result.returncode,0,result.stderr)
        self.assertEqual(json.loads(result.stdout)['usage']['calls'],10)


    def test_time_reservation_survives_crash(self):
        self.crash('read_intent');rt=Runtime(PROJECT,self.root/'run',self.root/'anchors')
        try:
            state=rt.store.check();self.assertGreaterEqual(state['usage']['seconds'],15)
            self.assertEqual(rt.run()['state'],'COMPLETED')
        finally:rt.close()

if __name__=='__main__':unittest.main(verbosity=2)
