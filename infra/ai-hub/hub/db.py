import os
import hashlib
from pathlib import Path
import psycopg
from psycopg.rows import dict_row

def connect(admin=False):
    password=Path(os.environ['DB_ADMIN_PASSWORD_FILE'] if admin else os.environ['DB_PASSWORD_FILE']).read_text().strip()
    return psycopg.connect(host='postgres',dbname='gptmax',user='postgres' if admin else 'hub_app',password=password,
                           connect_timeout=3,options='-c statement_timeout=5000 -c lock_timeout=3000',row_factory=dict_row)

def audit(db, job, event):
    db.execute('INSERT INTO hub.audit(job_id,event,revision) VALUES (%s,%s,%s)',(job['id'],event,job['revision']))

def migrate():
    with connect(admin=True) as db:
        db.execute('SELECT pg_advisory_xact_lock(391447)')
        db.execute('CREATE TABLE IF NOT EXISTS public.hub_migrations(name text PRIMARY KEY, sha256 text NOT NULL)')
        for path in sorted(Path('/app/infra/ai-hub/migrations').glob('*.sql')):
            sha=hashlib.sha256(path.read_bytes()).hexdigest()
            old=db.execute('SELECT sha256 FROM public.hub_migrations WHERE name=%s',(path.name,)).fetchone()
            if old:
                if old['sha256']!=sha: raise RuntimeError('migration_checksum_mismatch')
                continue
            db.execute(path.read_text())
            db.execute('INSERT INTO public.hub_migrations VALUES (%s,%s)',(path.name,sha))
        password=Path(os.environ['DB_PASSWORD_FILE']).read_text().strip()
        # SQL literal composition, never interpolate credentials into SQL/log output.
        from psycopg import sql
        if not db.execute("SELECT 1 FROM pg_roles WHERE rolname='hub_app'").fetchone():
            db.execute(sql.SQL('CREATE ROLE hub_app LOGIN PASSWORD {}').format(sql.Literal(password)))
        db.execute('GRANT CONNECT ON DATABASE gptmax TO hub_app')
        db.execute('GRANT USAGE ON SCHEMA hub TO hub_app')
        db.execute('GRANT SELECT,INSERT,UPDATE ON hub.jobs TO hub_app')
        db.execute('GRANT SELECT,INSERT ON hub.requests,hub.audit TO hub_app')
        db.execute('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA hub TO hub_app')

if __name__=='__main__': migrate()
