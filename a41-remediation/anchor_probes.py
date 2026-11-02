"""Synthetic anchor investigation. Never repairs or advances a trusted anchor."""
import argparse,json,os,sqlite3,subprocess,sys
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1];PROJECT=ROOT/'agent-engine-a1';sys.path.insert(0,str(PROJECT))
from a1.runtime import Runtime
from a1.contracts import REPO,engine_pin,IntegrityError

def snapshot(r):
 a=json.loads(r.store.anchor_path.read_text()) if r.store.anchor_path.exists() else {}
 return {'pid':os.getpid(),'cwd':str(Path.cwd()),'source_pin':engine_pin(),'root':str(r.store.root),'anchors':str(r.store.anchors),'events':len(r.store.events()),'anchor_sequence':a.get('seq'),'in_transaction':r.store.db.in_transaction,'journal_mode':r.store.db.execute('PRAGMA journal_mode').fetchone()[0],'synchronous':r.store.db.execute('PRAGMA synchronous').fetchone()[0],'files':{p.name:p.stat().st_size for p in r.store.root.glob('journal.sqlite*')}}

def main(out):
 out.mkdir(parents=True,exist_ok=False);records=[]
 for i in range(5):
  dest=out/f'clean-{i}';arg=str(dest) if i%2==0 else os.path.relpath(dest,PROJECT)
  cmd=[sys.executable,'-B','-m','a1','demo','--output',arg];r=subprocess.run(cmd,cwd=PROJECT,capture_output=True,text=True)
  (out/f'clean-{i}.log').write_text(r.stdout+r.stderr)
  diagnostics=[]
  for db in dest.glob('working/*/journal.sqlite'):
   connection=sqlite3.connect(db);n=connection.execute('SELECT count(*) FROM events').fetchone()[0];connection.close();anchor=dest/'anchors'/db.parent.name/'anchor.json'
   diagnostics.append({'path':str(db),'events':n,'anchor_sequence':json.loads(anchor.read_text())['seq'] if anchor.exists() else None})
  records.append({'case':'clean','iteration':i,'pid':os.getpid(),'cwd':str(PROJECT),'source_pin':engine_pin(),'argv':cmd,'exit_code':r.returncode,'diagnostics':diagnostics})
  if r.returncode:raise RuntimeError('clean_demo_failed; retain original output')
 # Known rollback mechanism: retain an early SQLite backup and a later external anchor.
 r=Runtime(PROJECT,out/'rollback/run',out/'rollback/anchors');r.create('Review GitHub repository '+REPO)
 early=snapshot(r);backup=sqlite3.connect(out/'early.sqlite');r.store.db.backup(backup);backup.close();r.run();late=snapshot(r);r.close()
 import shutil
 shutil.copyfile(out/'early.sqlite',out/'rollback/run/journal.sqlite')
 r=Runtime(PROJECT,out/'rollback/run',out/'rollback/anchors')
 try:
  after=snapshot(r)
  try:r.store.check();raise RuntimeError('rollback accepted')
  except IntegrityError as e:reason=str(e)
  records.append({'case':'deliberate_database_rollback','before':early,'late':late,'after':after,'result':reason})
 finally:r.close()
 # Fault at anchor write, after successful SQLite COMMIT: expected fail-closed window.
 r=Runtime(PROJECT,out/'commit-window/run',out/'commit-window/anchors');r.create('Review GitHub repository '+REPO);before=snapshot(r)
 import a1.storage as storage
 original=storage.atomic_json
 def crash(path,value):
  if path==r.store.anchor_path:raise OSError('injected_after_sqlite_commit')
  return original(path,value)
 try:
  with patch('a1.storage.atomic_json',side_effect=crash):
   try:r.run()
   except OSError:pass
  after=snapshot(r)
  try:r.store.check();raise RuntimeError('unanchored commit accepted')
  except IntegrityError as e:reason=str(e)
  records.append({'case':'sqlite_commit_before_anchor_fault','before':before,'after':after,'result':reason})
 finally:r.close()
 # Reader-pinned WAL snapshot can observe an old journal with a newly advanced anchor.
 r=Runtime(PROJECT,out/'reader/run',out/'reader/anchors');r.create('Review GitHub repository '+REPO)
 r.store.db.execute('BEGIN');before=snapshot(r)
 writer=Runtime(PROJECT,out/'reader/run',out/'reader/anchors')
 try:writer.run();latest=snapshot(writer)
 finally:writer.close()
 try:
  observed=snapshot(r)
  try:r.store.check();raise RuntimeError('stale read accepted')
  except IntegrityError as e:reason=str(e)
  r.store.db.execute('ROLLBACK') # end probe's explicit read transaction, not data/anchor repair
  r.store.check();records.append({'case':'explicit_reader_snapshot','before':before,'writer':latest,'reader':observed,'result':reason,'after_read_transaction_ends':snapshot(r)})
 finally:r.close()
 result={'work_incident' :'ROOT_CAUSE_NOT_CONFIRMED','source_pin':engine_pin(),'records':records,'integrity_not_weakened':True,'no_anchor_repair':True}
 (out/'diagnostics.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'clean_runs':5,'faults':3,'work_incident':'ROOT_CAUSE_NOT_CONFIRMED'}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args();main(a.output)
