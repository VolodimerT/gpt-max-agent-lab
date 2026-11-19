"""Run existing real PostgreSQL tests on a new loopback-only disposable Docker server.
Use the separate hash-locked Hub venv. No production DSN, password arguments or deletion.
Usage: python postgres_lab.py /new/private /new/evidence [unittest test names...]
"""
import json
import os
import secrets
import subprocess
import sys
import time
import uuid
from pathlib import Path
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

repo=Path(__file__).resolve().parents[2]
private=Path(sys.argv[1]).resolve();private.mkdir(mode=0o700,parents=True,exist_ok=False)
output=Path(sys.argv[2]).resolve();output.mkdir(parents=True,exist_ok=False)
files=private/'files';files.mkdir(mode=0o700)
pw=secrets.token_hex(32);app_pw=secrets.token_hex(32)
password=private/'postgres-password';password.write_text(pw);password.chmod(0o444)
name='gptmax-final-pg-'+uuid.uuid4().hex[:10]
image='postgres:17-alpine@sha256:266d3c257594e195b309ae9d1805e54c788f1d7b375f56bf6c367aac6c917e7b'
cid=subprocess.check_output(['docker','run','-d','--name',name,'--label','gptmax.mission=final-20261115',
    '-p','127.0.0.1::5432','-v',str(password)+':/run/secrets/postgres:ro','-v',str(files)+':/qa',
    '-v',name+'-data:/var/lib/postgresql/data','-e','POSTGRES_PASSWORD_FILE=/run/secrets/postgres',
    '-e','POSTGRES_DB=gptmax_qa_native',image],text=True).strip()
try:
    port=int(subprocess.check_output(['docker','port',name,'5432/tcp'],text=True).strip().rsplit(':',1)[1])
    admin=dict(host='127.0.0.1',port=port,dbname='gptmax_qa_native',user='postgres',password=pw)
    deadline=time.monotonic()+40
    while True:
        try:
            with psycopg.connect(**admin) as db:
                db.execute(sql.SQL('CREATE ROLE hub_app LOGIN PASSWORD {}').format(sql.Literal(app_pw)))
            break
        except psycopg.OperationalError:
            if time.monotonic()>deadline:raise RuntimeError('qa_postgres_startup') from None
            time.sleep(.2)
    wrappers=private/'bin';wrappers.mkdir(mode=0o700)
    for command in ('pg_dump','pg_restore'):
        script='''#!/usr/bin/env python3
import os,subprocess,sys
args=[]
prefix=os.environ['HUB_QA_FILES']+'/'
for value in sys.argv[1:]:
 args.append('/qa/'+value[len(prefix):] if value.startswith(prefix) else value)
cmd=['docker','exec','-i','--user',str(os.getuid())+':'+str(os.getgid()),'-e','PGHOST=127.0.0.1','-e','PGPORT=5432']
for key in ('PGUSER','PGPASSWORD','PGDATABASE'):
 if key in os.environ:cmd+=['-e',key]
cmd+=[os.environ['HUB_QA_PG_CONTAINER'],os.path.basename(sys.argv[0]),*args]
sys.exit(subprocess.call(cmd))
'''
        path=wrappers/command;path.write_text(script);path.chmod(0o700)
    env=os.environ.copy()
    env.update(HUB_QA_ADMIN_DSN=make_conninfo(**admin),
               HUB_QA_APP_DSN=make_conninfo(**{**admin,'user':'hub_app','password':app_pw}),
               HUB_QA_PG_CONTAINER=name,HUB_QA_FILES=str(files),TMPDIR=str(files),
               PATH=str(wrappers)+os.pathsep+env['PATH'],
               PYTHONPATH=os.pathsep.join(str(repo/p) for p in ('infra/ai-hub','agent-engine-a1','android-control-a3')),
               PYTHONDONTWRITEBYTECODE='1',NO_PROXY='*',no_proxy='*')
    args=[sys.executable,'-B',str(repo/'infra/ai-hub/tests/postgres_qa.py'),*sys.argv[3:]]
    with (output/'tests.log').open('wb') as log:
        result=subprocess.run(args,env=env,cwd=repo,stdout=log,stderr=subprocess.STDOUT,timeout=180)
    (output/'receipt.json').write_text(json.dumps({'container':name,'image':image,'exit_code':result.returncode,
        'test_names':sys.argv[3:] or ['all'],'synthetic_only':True,'credentials_exported':False},indent=2)+'\n')
    print(json.dumps({'exit_code':result.returncode,'log':str(output/'tests.log'),'synthetic_only':True}))
finally:
    subprocess.run(['docker','stop','-t','3',name],capture_output=True,timeout=15)
sys.exit(result.returncode)
