"""Real quiesced backup + empty-project restore; source data is SYNTHETIC ONLY.
Run after stack_qa.py: restore_drill.py source.env /new/private-root /new/evidence-dir
Never copies databases/archives into the source/review package.
"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

source=Path(sys.argv[1]).resolve();private=Path(sys.argv[2]).resolve();out=Path(sys.argv[3]).resolve()
root=Path(__file__).resolve().parents[1]
sys.argv=[sys.argv[0],str(source),str(out)]
spec=importlib.util.spec_from_file_location('h1stack',root/'tests/stack_qa.py')
qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
qa.StackQA.setUpClass();client=qa.StackQA()
qa.compose('--profile','lab','stop','worker')
a,nonce=client.approve(client.create());a=client.enqueue(a,nonce)
b,nonce=client.approve(client.create());b=client.enqueue(b,nonce)
qa.compose('run','--rm','--no-deps','-T','api','python','-B','-c','from hub.service import Hub; import os; j=Hub().claim("restore-fault"); os._exit(87 if j else 88)',allowed=(87,))
private.mkdir(mode=0o700,parents=True,exist_ok=False)
backup=private/'backup'
env=os.environ.copy();env['COMPOSE_ENV_FILES']=str(source);env['COMPOSE_FILE']=str(root/'compose.yaml')
def script(name,args,environment):
    result=subprocess.run(['sh',str(root/'scripts'/name),*args],cwd=root,env=environment,capture_output=True)
    (out/(name+'.log')).write_bytes(result.stdout+result.stderr)
    if result.returncode:raise RuntimeError(name+' exit '+str(result.returncode))
script('backup.sh',[str(backup)],env)
# The source is a disposable QA project. Release container writable layers
# before creating the independent restore target. Named volumes remain intact.
qa.compose('--profile','lab','rm','-s','-f','worker','api','ingress','redis','postgres')
subprocess.run([sys.executable,str(root/'scripts/lab-config.py'),str(private/'target')],check=True,capture_output=True)
target=private/'target/compose.env'
target.write_text(target.read_text().replace('gptmax-h1-lab',qa.CONFIG['COMPOSE_PROJECT_NAME']+'-restore').replace('HUB_PORT=8443','HUB_PORT='+str(int(qa.CONFIG['HUB_PORT'])+1)))
qa.ENV=target;qa.CONFIG=dict(line.split('=',1) for line in target.read_text().splitlines() if line)
qa.PREFIX=['docker','compose','--env-file',str(target),'-f',str(root/'compose.yaml')]
qa.compose('up','-d','--wait','--wait-timeout','45','postgres')
qa.compose('run','--rm','init-state')
env['COMPOSE_ENV_FILES']=str(target)
corrupted=private/'corrupted-copy'
shutil.copytree(backup,corrupted)
with (corrupted/'database.dump').open('ab') as dump:
    dump.write(b'synthetic corruption probe')
probe=subprocess.run(['sh',str(root/'scripts/restore.sh'),str(corrupted),'--empty-lab-target'],
                     cwd=root,env=env,capture_output=True)
(out/'restore-corruption-refusal.log').write_bytes(probe.stdout+probe.stderr)
if probe.returncode==0 or b'backup_checksum' not in probe.stderr:
    raise RuntimeError('corruption_not_rejected')
if qa.sql("SELECT count(*) FROM information_schema.tables WHERE table_schema IN ('hub','public')")!='0':
    raise RuntimeError('corruption_probe_modified_target')
script('restore.sh',[str(backup),'--empty-lab-target'],env)
queued=qa.sql("SELECT state||':'||(nonce IS NULL)::text||':'||(approval_until IS NULL)::text FROM hub.jobs WHERE id='"+b['id']+"'")
claimed=qa.sql("SELECT state||':'||claimed::text FROM hub.jobs WHERE id='"+a['id']+"'")
if queued!='BLOCKED:true:true':raise RuntimeError('restore_queued_authority_not_fenced')
if claimed!='RECOVERY_REQUIRED:true':raise RuntimeError('restore_spent_identity_not_fenced')
code='from hub.service import Hub; h=Hub(); job=h.claim("restore-probe"); exit(1 if job else 0)'
qa.compose('run','--rm','--no-deps','-T','api','python','-B','-c',code)
verify='''from hub.db import connect
from hub.service import Hub
from a1.contracts import digest
h=Hub()
with connect() as d:
 rows=d.execute("SELECT id,result FROM hub.jobs WHERE state='COMPLETED'").fetchall()
 if not rows: raise RuntimeError('no_completed_fixture')
 for row in rows:
  snapshot=h.executor.snapshot(row['id'])
  if snapshot['verification']!='VERIFIED' or digest(snapshot)!=digest(row['result']):raise RuntimeError('restored_evidence_mismatch')
 print('RESTORED_CANONICAL_VERIFIED',len(rows))
'''
result=qa.compose('run','--rm','--no-deps','-T','api','python','-B','-c',verify)
# Second restore must refuse existing target instead of overwriting it.
second=subprocess.run(['sh',str(root/'scripts/restore.sh'),str(backup),'--empty-lab-target'],cwd=root,env=env,capture_output=True)
(out/'restore-nonempty-refusal.log').write_bytes(second.stdout+second.stderr)
if second.returncode!=2:raise RuntimeError('nonempty_restore_not_denied')
manifest=json.loads((backup/'SHA256.json').read_text())
(out/'restore-receipt.json').write_text(json.dumps({'result':'PASS','queued_approval':queued,'spent_identity':claimed,'canonical_verification':result.stdout.decode().strip(),'nonempty_refusal_exit':second.returncode,'backup_hashes':manifest,'source_project':dict(line.split('=',1) for line in source.read_text().splitlines() if line)['COMPOSE_PROJECT_NAME'],'target_project':qa.CONFIG['COMPOSE_PROJECT_NAME'],'execution':'SYNTHETIC_LAB_ONLY'},indent=2)+'\n')
print('PASS: quiesced backup, corrupt-copy refusal without SQL writes, clean restore, evidence integrity, approval invalidation, spent identity and overwrite refusal')
