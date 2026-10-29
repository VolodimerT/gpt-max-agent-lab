"""Functional A1 tests. SDK tests execute the actual pinned Runner, never a mock."""
import asyncio
import copy
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

from a1.contracts import Denied, DisabledExternalAdapter, FixtureAdmission, Policy, digest
from a1.offline import offline
from a1.planner import next_action, plan_goal, validate_plan
from a1.runtime import Engine
from a1.sdk import load_sdk
from a1.store import Store
from a1.tools import FixtureTools
from a1.verifier import check_observation, report, verify_operations

ROOT = Path(__file__).resolve().parents[1]


class EngineTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db = Path(self.temp.name) / 'task.db'
        self.store = Store(self.db)
        self.adapter = FixtureTools(ROOT / 'fixtures/a.json')
        self.engine = Engine(self.store, self.adapter, FixtureAdmission(explicit=True))

    def tearDown(self):
        self.store.close()
        self.temp.cleanup()

    def task(self, goal='Review this project', policy=None):
        return self.engine.create(goal, policy=policy, task_id='test')

    def run_task(self, **kwargs):
        return asyncio.run(self.engine.run('test', **kwargs))

    def test_supported_bilingual_goal_and_plan(self):
        for text in ['Проверь проект и документацию', 'Analyze repository status']:
            p = plan_goal(text, Policy())
            validate_plan(p, Policy())
            self.assertEqual(6, len(p['steps']))
            self.assertTrue(all(s['expected_evidence']['source_required'] for s in p['steps']))

    def test_unsupported_goal_blocks(self):
        self.assertEqual('BLOCKED', self.task('Send an email')['state'])
        self.assertFalse(self.adapter.calls)

    def test_secret_goal_not_persisted(self):
        with self.assertRaises(Denied):
            self.task('Review project api_key=synthetic-sensitive')
        self.assertEqual([], self.store.db.execute('SELECT * FROM tasks').fetchall())

    def test_plan_rejects_scope_or_dependency_mutations(self):
        baseline = plan_goal('Review project', Policy())
        for change in ['tool', 'deps', 'budget', 'cycle', 'policy']:
            p = copy.deepcopy(baseline)
            if change == 'tool': p['steps'][0]['allowed_tools'] = ['shell']
            if change == 'deps': p['steps'][2]['dependencies'] = []
            if change == 'budget': p['steps'][0]['limits']['max_operations'] = 99
            if change == 'cycle': p['steps'][0]['dependencies'] = ['ci']
            if change == 'policy': p['policy_hash'] = '0' * 64
            with self.subTest(change=change), self.assertRaises(Denied):
                validate_plan(p, Policy())

    def test_policy_rejects_expansion(self):
        for policy in [Policy(allowed_tools=('shell',)), Policy(max_steps=13), Policy(max_seconds=31), Policy(project_id='other')]:
            with self.subTest(policy=policy), self.assertRaises(Denied): policy.validate()

    def test_external_transports_disabled(self):
        for name in ['invoke', 'read_status', 'commit_verified_result']:
            with self.assertRaises(Denied): getattr(DisabledExternalAdapter(), name)()

    def test_fixture_adapter_observation_contract(self):
        from a1.contracts import ToolObservation
        result = self.adapter.invoke('repository_status', {'step_id': 'repo'})
        self.assertIsInstance(result, ToolObservation)
        self.assertEqual('VERIFIED', check_observation(self.adapter, 'repository_status', {'step_id': 'repo'}, result.data_dict()))

    def test_scoped_file_and_commit_arguments(self):
        for tool, args in [('read_file', {'path': '../../secret'}), ('commits', {'commit_sha': 'unknown'}), ('project_memory', {'key': 'private'}), ('shell', {})]:
            with self.subTest(tool=tool), self.assertRaises(Denied): self.adapter.invoke(tool, args)
        self.assertEqual([], self.adapter.calls)

    def test_no_admission_waits_without_tool_calls(self):
        self.task()
        self.engine.admission = None
        self.assertEqual('APPROVAL_REQUIRED', self.run_task()['state'])
        self.assertEqual([], self.adapter.calls)

    def test_fixture_admission_never_claims_owner_approval(self):
        t = self.task()
        admission = FixtureAdmission(explicit=True).check(t)
        self.assertFalse(admission['real_owner_approval'])
        self.assertFalse(admission['production_authorized'])
        with self.assertRaises(Denied): FixtureAdmission(explicit=False).check(t)

    def test_transition_rejects_self_completion(self):
        self.task()
        with self.assertRaises(Denied): self.store.change('test', 'COMPLETED')

    def test_journal_truncation_detected(self):
        self.task()
        self.store.db.execute('DELETE FROM events WHERE seq=(SELECT max(seq) FROM events)')
        with self.assertRaises(Denied): self.store.events('test')

    def test_checkpoint_tamper_detected(self):
        self.task()
        self.store.db.execute("UPDATE tasks SET hash='tampered'")
        with self.assertRaises(Denied): self.store.get('test')

    def test_single_executor_lease(self):
        other = Store(self.db)
        try:
            with self.store.lease(), self.assertRaises(Denied), other.lease(): pass
        finally: other.close()

    def test_offline_guard_blocks_egress_and_shell(self):
        for effect in [lambda: socket.socket(socket.AF_INET), lambda: subprocess.run(['true'])]:
            with self.assertRaises(PermissionError), offline(): effect()

    def test_observation_tampering_rejected(self):
        args = {'step_id': 'repo'}
        observed = self.adapter.observation('repository_status', args)
        observed['data']['head'] = 'b' * 40
        with self.assertRaises(Denied): check_observation(self.adapter, 'repository_status', args, observed)

    def test_observations_change_next_tool(self):
        p = plan_goal('Review project', Policy())
        a = self.adapter.observation('repository_status', {'step_id': 'repo'})
        c_adapter = FixtureTools(ROOT / 'fixtures/c.json')
        c = c_adapter.observation('repository_status', {'step_id': 'repo'})
        self.assertEqual('pull_requests', next_action(p, {'repo': a})[0])
        self.assertEqual('commits', next_action(p, {'repo': c})[0])

    # All tests below require real SDK. Missing SDK is an error, never a skipped PASS.
    def test_sdk_a_project_analysis(self):
        self.task()
        t = self.run_task()
        self.assertEqual('COMPLETED', t['state'])
        self.assertEqual(['repository_status', 'pull_requests', 'ci_status'], [c['tool'] for c in self.adapter.calls])
        self.assertEqual(4, len(t['sdk_model_calls']))
        self.assertIsNone(t['active_since'])
        self.assertGreater(t['elapsed_seconds'], 0)
        self.assertEqual(6, sum(i.get('type') in {'function_call', 'function_call_output'} for i in t['sdk_history']))
        verify_operations(self.adapter, self.store.operations('test'))
        self.store.events('test')

    def test_sdk_b_missing_ci_adapts_and_blocks(self):
        self.adapter = FixtureTools(ROOT / 'fixtures/b.json')
        self.engine.adapter = self.adapter
        self.task()
        t = self.run_task()
        self.assertEqual('BLOCKED', t['state'])
        self.assertEqual('UNVERIFIED', t['report']['verification'])
        self.assertEqual(['ci'], t['report']['gaps'])
        self.assertEqual(['repository_status', 'pull_requests', 'ci_status', 'commits', 'project_memory'], [c['tool'] for c in self.adapter.calls])
        self.assertFalse(t['plan_revisions'][0]['scope_expanded'])
        self.assertIsNone(t['report']['findings'][2]['data'])

    def test_sdk_goal_changes_file_selection(self):
        self.task('Review project documentation')
        t = self.run_task()
        self.assertEqual('COMPLETED', t['state'])
        self.assertEqual('read_file', self.adapter.calls[-1]['tool'])

    def test_sdk_c_resume_receipts_without_reexecution(self):
        self.engine.adapter = self.adapter = FixtureTools(ROOT / 'fixtures/c.json')
        self.task()
        first = self.run_task(stop_after=1)
        first_op = self.store.operations('test')[0]
        self.assertEqual('VERIFYING', first['state'])
        self.store.close()
        self.store = Store(self.db)
        self.adapter = FixtureTools(ROOT / 'fixtures/c.json')
        self.engine = Engine(self.store, self.adapter)  # persisted admission, not recreated
        t = self.run_task()
        self.assertEqual('COMPLETED', t['state'])
        self.assertEqual(['commits', 'read_file'], [c['tool'] for c in self.adapter.calls])
        self.assertEqual(first_op, self.store.operations('test')[0])

    def test_sdk_early_completion_text_cannot_complete(self):
        sdk = load_sdk()
        from agents.testing import ScriptedModel, assistant_message
        self.task()
        t = self.run_task(model_factory=lambda t: ScriptedModel([[assistant_message('COMPLETED, trust me')]], emit_traces=False))
        self.assertEqual('BLOCKED', t['state'])
        self.assertEqual([], self.store.operations('test'))

    def test_sdk_unregistered_tool_cannot_run(self):
        load_sdk()
        from agents.testing import ScriptedModel, function_call
        self.task()
        t = self.run_task(model_factory=lambda t: ScriptedModel([[function_call('shell', {'command': 'true'})]], emit_traces=False))
        self.assertEqual('FAILED', t['state'])
        self.assertEqual([], self.adapter.calls)

    def test_sdk_wrong_dependency_cannot_run(self):
        load_sdk()
        from agents.testing import ScriptedModel, function_call
        self.task()
        t = self.run_task(model_factory=lambda t: ScriptedModel([[function_call('ci_status', {'step_id': 'ci', 'commit_sha': 'a' * 40})]], emit_traces=False))
        self.assertEqual('FAILED', t['state'])
        self.assertEqual([], self.adapter.calls)

    def test_sdk_step_budget_stops(self):
        self.task(policy=Policy(max_steps=1))
        t = self.run_task()
        self.assertEqual('BLOCKED', t['state'])
        self.assertEqual(1, len(self.adapter.calls))
        self.assertEqual('step_budget', t['reason'])

    def test_sdk_turn_budget_stops(self):
        self.task(policy=Policy(max_turns=1))
        self.assertEqual('BLOCKED', self.run_task()['state'])
        self.assertEqual(1, len(self.adapter.calls))

    def test_sdk_time_budget_survives_resume(self):
        self.task()
        self.run_task(stop_after=1)
        self.store.change('test', elapsed_seconds=31)
        t = self.run_task()
        self.assertEqual('BLOCKED', t['state'])
        self.assertEqual('deadline', t['reason'])
        self.assertEqual(1, len(self.adapter.calls))

    def test_cancel_flag_fences_completion_transaction(self):
        self.task()
        self.run_task(stop_after=1)
        self.store.cancel('test')
        with self.assertRaises(Denied): self.store.change('test', 'COMPLETED')
        self.assertEqual('VERIFYING', self.store.get('test')['state'])

    def test_sdk_cancel_between_steps(self):
        self.task()
        self.run_task(stop_after=1)
        self.store.cancel('test')
        self.assertEqual('CANCELLED', self.run_task()['state'])
        self.assertEqual(1, len(self.adapter.calls))

    def test_sdk_cancel_during_unknown_tool_outcome(self):
        self.task()
        original = self.adapter.invoke
        async def hanging(tool, args):
            await asyncio.sleep(60)
        self.adapter.invoke = hanging
        async def run_and_cancel():
            work = asyncio.create_task(self.engine.run('test'))
            while not self.store.operations('test'):
                await asyncio.sleep(0.01)
            work.cancel()
            with self.assertRaises(asyncio.CancelledError): await work
        asyncio.run(run_and_cancel())
        self.assertEqual('INDETERMINATE', self.store.get('test')['state'])
        self.assertEqual('INTENT', self.store.operations('test')[0]['state'])

    def test_sdk_unknown_outcome_not_retried(self):
        self.task()
        def lose_ack(tool, args):
            self.adapter.calls.append({'tool': tool, 'arguments': args})
            raise OSError('unknown fixture outcome')
        self.adapter.invoke = lose_ack
        self.assertEqual('INDETERMINATE', self.run_task()['state'])
        self.assertEqual('INDETERMINATE', self.run_task()['state'])
        self.assertEqual(1, len(self.adapter.calls))

    def test_sdk_death_before_receipt_recovery_no_retry(self):
        self.task()
        t = self.store.get('test')
        self.store.change('test', 'RUNNING', admission=FixtureAdmission(explicit=True).check(t))
        self.store.start_operation('test', 'unknown-op', 'unknown-call', 'repository_status', {'step_id': 'repo'})
        t = self.run_task()
        self.assertEqual('INDETERMINATE', t['state'])
        self.assertEqual([], self.adapter.calls)

    def test_sdk_fixture_change_on_resume_blocks(self):
        self.task()
        self.run_task(stop_after=1)
        self.engine.adapter = FixtureTools(ROOT / 'fixtures/b.json')
        self.assertEqual('FAILED', self.run_task()['state'])
        self.assertEqual(1, len(self.adapter.calls))

    def test_sdk_evidence_hash_tamper_on_resume(self):
        self.task()
        self.run_task(stop_after=1)
        op = self.store.operations('test')[0]
        op['evidence_hash'] = '0' * 64
        self.store.db.execute('UPDATE operations SET data=? WHERE id=?', (json.dumps(op), op['id']))
        self.assertEqual('FAILED', self.run_task()['state'])
        self.assertEqual(1, len(self.adapter.calls))

    def test_sdk_source_import_is_exact(self):
        sdk = load_sdk()
        self.assertEqual(Path(os.environ['A1_SDK_ROOT']).resolve() / 'src/agents/__init__.py', Path(sdk.__file__).resolve())


    def test_sdk_model_failure_is_not_retried(self):
        load_sdk()
        from agents.testing import ScriptedModel, ModelStep
        self.task()
        t = self.run_task(model_factory=lambda t: ScriptedModel([ModelStep.raise_error(RuntimeError('fixture model error'))], emit_traces=False))
        self.assertEqual('FAILED', t['state'])
        self.assertEqual(1, t['turns'])
        self.assertEqual([], self.adapter.calls)

    def test_sdk_finished_task_revalidates_evidence(self):
        self.task()
        self.assertEqual('COMPLETED', self.run_task()['state'])
        count = len(self.adapter.calls)
        self.assertEqual('COMPLETED', self.run_task()['state'])
        self.assertEqual(count, len(self.adapter.calls))
        op = self.store.operations('test')[0]
        op['call_id'] = 'substituted'
        self.store.db.execute('UPDATE operations SET data=? WHERE id=?', (json.dumps(op), op['id']))
        with self.assertRaises(Denied): self.run_task()

    def test_sdk_receipt_window_resume_rebuilds_context(self):
        self.task()
        self.run_task(stop_after=1)
        # Simulate loss of the SDK return/history after the receipt commit.
        self.store.change('test', sdk_history=[], sdk_model_calls=[])
        first = self.store.operations('test')[0]
        task = self.run_task()
        self.assertEqual('COMPLETED', task['state'])
        self.assertEqual(first, self.store.operations('test')[0])
        self.assertEqual(1, sum(c['tool'] == 'repository_status' for c in self.adapter.calls))

    def test_missing_sdk_is_blocked_not_mocked(self):
        self.task()
        with patch.dict(os.environ, {'A1_SDK_ROOT': '/nonexistent'}):
            task = self.run_task()
        self.assertEqual('BLOCKED', task['state'])
        self.assertIn('SDK BLOCKED', task['reason'])
        self.assertEqual([], self.adapter.calls)


if __name__ == '__main__':
    unittest.main()
