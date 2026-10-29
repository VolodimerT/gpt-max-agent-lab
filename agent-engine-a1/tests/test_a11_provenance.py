import copy
import json
import tempfile
import unittest
from pathlib import Path
from a1.contracts import SourceError,REPO
from a1.runtime import Runtime
from a1.provenance import validate_source
PROJECT=Path(__file__).resolve().parents[1]
GOAL='Analyze GitHub repository PR and CI'

class ProvenanceTests(unittest.TestCase):
 def test_every_registered_result_has_complete_source_metadata(self):
  with tempfile.TemporaryDirectory() as tmp:
   rt=Runtime(PROJECT,Path(tmp)/'run',Path(tmp)/'anchors')
   try:
    rt.create(GOAL);state=rt.run()
    for step in state['plan']['steps']:
     source=validate_source(step['observation']['output'])
     self.assertEqual(set(source),{'format','profile','uri','revision','sha256','observed_at','completeness'})
    self.assertEqual(state['verification']['source_status']['status'],'FIXTURE_ONLY')
   finally:rt.close()
 def test_falsey_live_port_does_not_fall_back_to_fixture(self):
  class Missing:
   def __bool__(self):return False
   def read(self,op):raise SourceError('live_source_unavailable')
  with tempfile.TemporaryDirectory() as tmp:
   rt=Runtime(PROJECT,Path(tmp)/'run',Path(tmp)/'anchors',github=Missing())
   try:
    rt.create(GOAL);state=rt.run();self.assertEqual(state['state'],'FAILED')
    self.assertEqual(state['reason'],'live_source_unavailable')
    self.assertFalse(any(c['operation']=='evidence.write' for c in rt.tools.calls))
   finally:rt.close()
 def test_live_port_cannot_return_fixture_profile_as_live(self):
  fixture=json.loads((PROJECT/'fixtures/github.json').read_text())
  class Substitution:
   def read(self,op):return copy.deepcopy(fixture[op])
  with tempfile.TemporaryDirectory() as tmp:
   rt=Runtime(PROJECT,Path(tmp)/'run',Path(tmp)/'anchors',github=Substitution())
   try:
    rt.create(GOAL);state=rt.run();self.assertEqual(state['state'],'BLOCKED')
    self.assertEqual(state['reason'],'source_profile_substitution')
   finally:rt.close()
 def test_mixed_and_unverified_are_visible_for_offline_live_shaped_transport_fixture(self):
  # No live network call: exercise provenance of a host port that claims a live profile.
  fixture=json.loads((PROJECT/'fixtures/github.json').read_text())
  class ContractOnly:
   def read(self,op):
    value=copy.deepcopy(fixture[op]);value['profile']='live_read_only';value['completeness']='UNVERIFIED';return value
  with tempfile.TemporaryDirectory() as tmp:
   rt=Runtime(PROJECT,Path(tmp)/'run',Path(tmp)/'anchors',github=ContractOnly())
   try:
    rt.create(GOAL);state=rt.run();self.assertEqual(state['state'],'COMPLETED')
    source=state['verification']['source_status'];self.assertEqual(source['status'],'MIXED');self.assertEqual(source['live_truth'],'UNVERIFIED');self.assertFalse(source['complete'])
    report=json.loads(next((rt.store.root/'reports').glob('*.json')).read_text())['report']
    self.assertTrue(any('MIXED' in x for x in report['unverified']))
    self.assertTrue(any('UNVERIFIED' in x for x in report['unverified']))
   finally:rt.close()
