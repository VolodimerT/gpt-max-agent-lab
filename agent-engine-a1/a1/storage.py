"""Durable journal plus independently retained anchor. SQLite is not a trust root."""
from __future__ import annotations
import fcntl
import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from .contracts import IntegrityError, canonical, digest, safe
from .tools import atomic_json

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
        row=self.db.execute('SELECT snapshot FROM head WHERE id=1').fetchone()
        return json.loads(row[0]) if row else None

    def events(self):
        return [dict(row) for row in self.db.execute('SELECT seq,body,hash FROM events ORDER BY seq')]

    @property
    def anchor_path(self): return self.anchors/'anchor.json'

    def check(self):
        rows=self.events();state=self.load()
        if not rows or state is None: raise IntegrityError('journal_missing')
        try: anchor=json.loads(self.anchor_path.read_text())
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
        if anchor!={'seq':len(rows),'head':previous,'snapshot_hash':digest(state),'authority_hash':digest(state['authority'])}:
            raise IntegrityError('external_anchor_mismatch')
        return state

    def save(self,state,event,data=None):
        if safe(state)!=state or safe(data)!=data: raise IntegrityError('unsafe_journal_data')
        rows=self.events()
        if rows: self.check()
        elif self.anchor_path.exists(): raise IntegrityError('journal_rollback')
        seq=len(rows)+1
        body={'format':'gptmax.a1.event.v1','seq':seq,'previous':rows[-1]['hash'] if rows else ZERO,
              'event':event,'data':data,'snapshot_hash':digest(state),'authority_hash':digest(state['authority'])}
        h=digest(body)
        self.db.execute('BEGIN IMMEDIATE')
        try:
            self.db.execute('INSERT INTO events VALUES(?,?,?)',(seq,canonical(body),h))
            self.db.execute('INSERT INTO head VALUES(1,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot',(canonical(state),))
            self.db.execute('COMMIT')
        except BaseException:
            self.db.execute('ROLLBACK');raise
        # Crash between DB commit and anchor commit fails closed; no transparent rollback repair.
        atomic_json(self.anchor_path,{'seq':seq,'head':h,'snapshot_hash':digest(state),'authority_hash':digest(state['authority'])})
        return state

    def export(self,path:Path):
        self.check()
        path.write_text(''.join(canonical({**json.loads(x['body']),'hash':x['hash']})+'\n' for x in self.events()))
