"""Single-writer SQLite checkpoints; intent/receipt and state/event updates are atomic."""
from __future__ import annotations
import fcntl
import json
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from .contracts import Denied, TERMINAL, canonical, digest

EDGES = {
    'CREATED': {'PLANNED', 'BLOCKED', 'CANCELLED'},
    'PLANNED': {'APPROVAL_REQUIRED', 'BLOCKED', 'CANCELLED'},
    'APPROVAL_REQUIRED': {'RUNNING', 'BLOCKED', 'CANCELLED'},
    'RUNNING': {'VERIFYING', 'FAILED', 'BLOCKED', 'CANCELLED', 'INDETERMINATE'},
    'VERIFYING': {'RUNNING', 'COMPLETED', 'BLOCKED', 'FAILED', 'CANCELLED', 'INDETERMINATE'},
    'BLOCKED': set(), 'COMPLETED': set(), 'FAILED': set(), 'CANCELLED': set(), 'INDETERMINATE': set(),
}


class Store:
    def __init__(self, path: Path):
        self.path = path.resolve()
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, isolation_level=None, timeout=3)
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.execute('PRAGMA synchronous=FULL')
        self.db.executescript('''
          CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, data TEXT NOT NULL, hash TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS operations(id TEXT PRIMARY KEY, task_id TEXT NOT NULL, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, task_id TEXT NOT NULL, data TEXT NOT NULL, hash TEXT NOT NULL);
        ''')

    def close(self):
        self.db.close()

    @contextmanager
    def lease(self):
        with open(str(self.path) + '.lock', 'a') as stream:
            try:
                fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as exc:
                raise Denied('executor_already_running') from exc
            try:
                yield
            finally:
                fcntl.flock(stream, fcntl.LOCK_UN)

    @contextmanager
    def transaction(self):
        self.db.execute('BEGIN IMMEDIATE')
        try:
            yield
            self.db.execute('COMMIT')
        except BaseException:
            self.db.execute('ROLLBACK')
            raise

    def event(self, tid, kind, payload):
        previous = self.db.execute('SELECT hash FROM events WHERE task_id=? ORDER BY seq DESC LIMIT 1', (tid,)).fetchone()
        data = {'time': time.time(), 'kind': kind, 'payload': payload,
                'previous_hash': previous['hash'] if previous else None}
        self.db.execute('INSERT INTO events(task_id,data,hash) VALUES(?,?,?)', (tid, canonical(data), digest(data)))
        row = self.db.execute('SELECT data FROM tasks WHERE id=?', (tid,)).fetchone()
        if row is not None:
            task = json.loads(row['data'])
            self.save(task)

    def events(self, tid):
        rows = self.db.execute('SELECT * FROM events WHERE task_id=? ORDER BY seq', (tid,)).fetchall()
        previous = None
        result = []
        for row in rows:
            data = json.loads(row['data'])
            if digest(data) != row['hash'] or data['previous_hash'] != previous:
                raise Denied('journal_integrity')
            result.append({'sequence': row['seq'], **data, 'hash': row['hash']})
            previous = row['hash']
        task = self.get(tid)
        if task.get('journal_head') != previous:
            raise Denied('journal_truncated')
        transitions = [e['payload']['to'] for e in result if e['kind'] == 'transition']
        if not transitions or transitions[-1] != task['state']:
            raise Denied('journal_state_mismatch')
        return result

    def get(self, tid):
        row = self.db.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone()
        if row is None:
            raise Denied('task_not_found')
        data = json.loads(row['data'])
        if digest(data) != row['hash']:
            raise Denied('checkpoint_integrity')
        return data

    def save(self, task):
        row = self.db.execute('SELECT hash FROM events WHERE task_id=? ORDER BY seq DESC LIMIT 1', (task['id'],)).fetchone()
        task['journal_head'] = row['hash'] if row else None
        self.db.execute('INSERT OR REPLACE INTO tasks VALUES(?,?,?)', (task['id'], canonical(task), digest(task)))

    def create(self, task):
        with self.transaction():
            if self.db.execute('SELECT id FROM tasks WHERE id=?', (task['id'],)).fetchone():
                raise Denied('task_exists')
            self.save(task)
            self.event(task['id'], 'transition', {'from': None, 'to': 'CREATED'})

    def change(self, tid, target=None, **updates):
        with self.transaction():
            task = self.get(tid)
            old = task['state']
            if target == 'COMPLETED' and task['cancel_requested']:
                raise Denied('cancelled')
            if target is not None:
                if target not in EDGES[old]:
                    raise Denied('invalid_transition:' + old + ':' + target)
                task['state'] = target
                self.event(tid, 'transition', {'from': old, 'to': target})
            task.update(updates)
            self.save(task)
        return task

    def operations(self, tid):
        return [json.loads(r['data']) for r in self.db.execute('SELECT data FROM operations WHERE task_id=? ORDER BY rowid', (tid,))]

    def start_operation(self, tid, oid, call_id, tool, arguments):
        with self.transaction():
            task = self.get(tid)
            if task['state'] != 'RUNNING' or task['cancel_requested']:
                raise Denied('not_running_or_cancelled')
            if len(self.operations(tid)) >= task['policy']['max_steps']:
                raise Denied('step_budget')
            op = {'id': oid, 'task_id': tid, 'call_id': call_id, 'tool': tool,
                  'arguments': arguments, 'state': 'INTENT', 'started_at': time.time()}
            self.db.execute('INSERT INTO operations VALUES(?,?,?)', (oid, tid, canonical(op)))
            self.event(tid, 'operation_intent', op)
        return op

    def receive(self, op, observation, verification):
        tid = op['task_id']
        with self.transaction():
            task = self.get(tid)
            if task['state'] != 'RUNNING':
                raise Denied('receipt_state')
            op = {**op, 'state': 'RECEIVED', 'finished_at': time.time(),
                  'observation': observation, 'verification': verification}
            op['evidence_hash'] = digest({k: op[k] for k in ('id', 'task_id', 'call_id', 'state', 'tool', 'arguments', 'started_at', 'finished_at', 'observation', 'verification')})
            self.db.execute('UPDATE operations SET data=? WHERE id=?', (canonical(op), op['id']))
            task['state'] = 'VERIFYING'
            self.save(task)
            self.event(tid, 'operation_receipt', {'operation_id': op['id'], 'evidence_hash': op['evidence_hash'], 'verification': verification})
            self.event(tid, 'transition', {'from': 'RUNNING', 'to': 'VERIFYING'})
        return op

    def note(self, tid, kind, payload):
        with self.transaction():
            self.event(tid, kind, payload)

    def cancel(self, tid):
        with self.transaction():
            task = self.get(tid)
            if task['state'] in TERMINAL:
                return task
            task['cancel_requested'] = True
            self.save(task)
            self.event(tid, 'cancellation_requested', {})
        return task
