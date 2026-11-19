"""Real canonical cancellation/source-drift boundaries; synthetic local effects only."""
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from a1.runtime import Runtime
from a1.tools import atomic_json

PROJECT=Path(__file__).resolve().parents[1]
GOAL='Analyze GitHub repository PR and CI and report evidence'

class DispatchBoundary(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
        self.project=self.root/'project';shutil.copytree(PROJECT/'fixtures',self.project/'fixtures')
        self.runtime=Runtime(self.project,self.root/'run',self.root/'anchors')
        self.runtime.create(GOAL)
    def tearDown(self):self.runtime.close();self.tmp.cleanup()
    def at_write_intent(self,action):
        def hook(event,state):
            if event=='tool_intent' and next(s for s in state['plan']['steps'] if s['id']==state['inflight']['step_id'])['operation']=='evidence.write':action()
        self.runtime.hook=hook
    def test_cancel_before_dispatch_is_known_no_effect(self):
        self.at_write_intent(lambda:atomic_json(self.root/'run/cancel.request',{'origin':'synthetic-owner'}))
        state=self.runtime.run()
        self.assertEqual(state['state'],'CANCELLED')
        self.assertIsNone(state['inflight'])
        self.assertFalse(list((self.root/'run/reports').glob('*.json')))
        self.assertFalse(any(c['operation']=='evidence.write' for c in self.runtime.tools.calls))
    def test_cancel_after_dispatch_preserves_uncertain_effect(self):
        tools=self.runtime._tools(self.runtime.store.load());original=tools.invoke
        def invoke(operation,inputs,call_id):
            result=original(operation,inputs,call_id)
            if operation=='evidence.write':atomic_json(self.root/'run/cancel.request',{'origin':'synthetic-owner'})
            return result
        with patch.object(tools,'invoke',side_effect=invoke):state=self.runtime.run()
        self.assertEqual(state['state'],'INDETERMINATE')
        self.assertIsNotNone(state['inflight'])
        self.assertEqual(len(list((self.root/'run/reports').glob('*.json'))),1)
        self.assertFalse(any(c['operation']=='tasks.set' for c in tools.calls))
    def test_source_drift_after_intent_denied_before_write(self):
        self.at_write_intent(lambda:(self.project/'fixtures/project.txt').write_text('Changed synthetic source'))
        state=self.runtime.run()
        self.assertEqual(state['state'],'FAILED')
        self.assertIsNone(state['inflight'])
        self.assertFalse(list((self.root/'run/reports').glob('*.json')))
    def test_revocation_before_dispatch_has_no_unknown_write(self):
        self.at_write_intent(lambda:atomic_json(self.root/'anchors/grants.json',{'permissions':[]}))
        state=self.runtime.run()
        self.assertEqual(state['state'],'FAILED')
        self.assertIsNone(state['inflight'])
        self.assertFalse(list((self.root/'run/reports').glob('*.json')))

if __name__=='__main__':unittest.main()
