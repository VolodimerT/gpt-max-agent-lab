"""Durable journal plus independently retained anchor. SQLite is not a trust root."""
from __future__ import annotations
import fcntl
import json
import sqlite3
import os
import secrets
from contextlib import contextmanager
from pathlib import Path
from .contracts import IntegrityError, canonical, digest, safe
from .tools import atomic_json,read_confined
from .provenance import plan_contract

ZERO='0'*64

class Store:
    def __init__(self, root: Path, anchors: Path):
        self.root=root.resolve();self.anchors=anchors.resolve()
        if self.anchors==self.root or self.root in self.anchors.parents: raise IntegrityError('anchor_must_be_outside_run_storage')
        self.root.mkdir(parents=True,exist_ok=True);self.anchors.mkdir(parents=True,exist_ok=True)
        if (self.root/'journal.sqlite').is_symlink():raise IntegrityError('journal_database_symlink')
        self.db=sqlite3.connect(self.root/'journal.sqlite',isolation_level=None,timeout=1)
        self.db.row_factory=sqlite3.Row
        self.db.execute('PRAGMA journal_mode=WAL');self.db.execute('PRAGMA synchronous=FULL')
        self.db.executescript('''CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY,body TEXT NOT NULL,hash TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS head(id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL);
        ''')

    def close(self): self.db.close()

    @contextmanager
    def lock(self):
        with (self.root/'executor.lock').open('a') as f:
            try: fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError: raise IntegrityError('executor_busy') from None
            try: yield
            finally: fcntl.flock(f,fcntl.LOCK_UN)

    def load(self):
        row=self.db.execute('SELECT CASE WHEN length(snapshot)<=131072 THEN snapshot ELSE NULL END FROM head WHERE id=1').fetchone()
        if row and row[0] is None:raise IntegrityError('checkpoint_limit')
        return json.loads(row[0]) if row else None

    def events(self):
        result=[];size=0
        for row in self.db.execute('SELECT seq,body,hash FROM events ORDER BY seq'):
            size+=len(row['body'])
            if len(result)>=2048 or size>4194304:raise IntegrityError('journal_limit')
            result.append(dict(row))
        return result

    def seal_intent(self,state,initial_plan):
        path=self.anchors/'intent.json'
        if path.exists() or self.anchor_path.exists():raise IntegrityError('intent_already_exists')
        document={'format':'gptmax.a11.intent.v1','task_id':state['task_id'],'nonce':secrets.token_hex(16),
            'goal_hash':digest(state['goal']),'policy_hash':digest(state['authority']),
            'source_pins_hash':digest(state['authority']['source_pins']),
            'initial_plan_hash':digest(plan_contract(initial_plan)) if initial_plan else None}
        if safe(document)!=document:raise IntegrityError('unsafe_intent')
        state['intent_hash']=digest(document)
        # Exclusive creation: two roots cannot race to overwrite the same trusted intent.
        try:fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
        except FileExistsError:raise IntegrityError('intent_already_exists') from None
        with os.fdopen(fd,'w') as stream:
            stream.write(canonical(document)+'\n');stream.flush();os.fsync(stream.fileno())
        directory=os.open(self.anchors,os.O_RDONLY|os.O_DIRECTORY)
        try:os.fsync(directory)
        finally:os.close(directory)

    def check_intent(self,state):
        try:document=json.loads(read_confined(self.anchors,'intent.json',8192))
        except (OSError,ValueError):raise IntegrityError('external_intent_missing') from None
        nonce=document.get('nonce')
        if not isinstance(nonce,str) or len(nonce)!=32 or set(nonce)-set('0123456789abcdef'):raise IntegrityError('intent_nonce_contract')
        expected={'format':'gptmax.a11.intent.v1','task_id':state['task_id'],'nonce':document.get('nonce'),
            'goal_hash':digest(state['goal']),'policy_hash':digest(state['authority']),
            'source_pins_hash':digest(state['authority']['source_pins']),
            'initial_plan_hash':digest(plan_contract(state['plan_history'][0])) if state['plan_history'] else document['initial_plan_hash']}
        if document!=expected or state.get('intent_hash')!=digest(document):raise IntegrityError('immutable_intent_changed')
        return document

    @property
    def anchor_path(self): return self.anchors/'anchor.json'

    def check(self):
        rows=self.events();state=self.load()
        if not rows or state is None: raise IntegrityError('journal_missing')
        try: anchor=json.loads(read_confined(self.anchors,'anchor.json',8192))
        except (OSError,ValueError): raise IntegrityError('external_anchor_missing') from None
        previous=ZERO
        for n,row in enumerate(rows,1):
            body=json.loads(row['body'])
            if row['seq']!=n or body['seq']!=n or body['previous']!=previous or digest(body)!=row['hash']:
                raise IntegrityError('journal_integrity')
            if body['authority_hash']!=anchor['authority_hash']: raise IntegrityError('scope_changed')
            previous=row['hash']
        last=json.loads(rows[-1]['body'])
        if digest(state)!=last['snapshot_hash']: raise IntegrityError('checkpoint_integrity')
        if anchor!={'seq':len(rows),'head':previous,'snapshot_hash':digest(state),'authority_hash':digest(state['authority']),'intent_hash':state.get('intent_hash')}:
            raise IntegrityError('external_anchor_mismatch')
        self.check_intent(state)
        if safe(state)!=state or any(safe(json.loads(row['body']))!=json.loads(row['body']) for row in rows):raise IntegrityError('unsafe_checkpoint')
        if any(json.loads(row['body']).get('intent_hash')!=state['intent_hash'] for row in rows):raise IntegrityError('journal_intent_binding')
        return state

    def save(self,state,event,data=None):
        if safe(state)!=state or safe(data)!=data: raise IntegrityError('unsafe_journal_data')
        self.check_intent(state)
        rows=self.events()
        if rows: self.check()
        elif self.anchor_path.exists(): raise IntegrityError('journal_rollback')
        seq=len(rows)+1
        body={'format':'gptmax.a1.event.v1','seq':seq,'previous':rows[-1]['hash'] if rows else ZERO,
              'event':event,'data':data,'snapshot_hash':digest(state),'authority_hash':digest(state['authority']),'intent_hash':state['intent_hash']}
        h=digest(body)
        self.db.execute('BEGIN IMMEDIATE')
        try:
            self.db.execute('INSERT INTO events VALUES(?,?,?)',(seq,canonical(body),h))
            self.db.execute('INSERT INTO head VALUES(1,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot',(canonical(state),))
            self.db.execute('COMMIT')
        except BaseException:
            self.db.execute('ROLLBACK');raise
        # Crash between DB commit and anchor commit fails closed; no transparent rollback repair.
        atomic_json(self.anchor_path,{'seq':seq,'head':h,'snapshot_hash':digest(state),'authority_hash':digest(state['authority']),'intent_hash':state['intent_hash']})
        return state

    def export(self,path:Path):
        self.check()
        path.write_text(''.join(canonical({**json.loads(x['body']),'hash':x['hash']})+'\n' for x in self.events()))
