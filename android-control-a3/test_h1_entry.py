import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from lab_executor import LabExecutor

class EntryContention(unittest.TestCase):
 def test_status_reader_cannot_kill_new_lab_writer(self):
  with tempfile.TemporaryDirectory() as t:
   lab=LabExecutor(Path(t)/'lab');lab.create('b'*32,'Review GitHub repository')
   reader=lab.runtime('b'*32)
   try:
    with reader.store.lock():
     child=subprocess.Popen([sys.executable,'-B',str(Path(__file__).parent/'lab_executor.py'),str(lab.root),'b'*32],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
     time.sleep(.25)
     self.assertIsNone(child.poll(),'writer must wait for pre-execution reader, not exit')
    stdout,stderr=child.communicate(timeout=10)
    self.assertEqual(child.returncode,0,stderr.decode())
    snapshot=lab.snapshot('b'*32)
    self.assertEqual(snapshot['state'],'COMPLETED')
    self.assertEqual(snapshot['usage']['calls'],16)
   finally:
    reader.close()
    if 'child' in locals() and child.poll() is None:child.kill();child.communicate()
 def test_no_retry_after_runtime_boundary(self):
  from unittest.mock import Mock,patch
  from a1.contracts import IntegrityError
  with tempfile.TemporaryDirectory() as t:
   lab=LabExecutor(t);runtime=Mock()
   def create(mid,hook):
    def run():hook('running',{});raise IntegrityError('executor_busy')
    runtime.run.side_effect=run;return runtime
   with patch.object(lab,'runtime',side_effect=create):
    with self.assertRaisesRegex(IntegrityError,'executor_busy'):lab.execute('b'*32)
   self.assertEqual(runtime.run.call_count,1);runtime.close.assert_called_once()

if __name__=='__main__':unittest.main()
