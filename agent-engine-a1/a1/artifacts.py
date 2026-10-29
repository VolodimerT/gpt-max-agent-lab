"""Portable evidence export; verifier requires the separately retained anchor."""
import json
import shutil
import sqlite3
import tempfile
from pathlib import Path
from .contracts import canonical, IntegrityError
from .storage import Store
from .tools import atomic_json
from .verifier import verify


def export(runtime,target:Path):
    target.mkdir(parents=True,exist_ok=True)
    state=runtime.store.check();atomic_json(target/'checkpoint.json',state)
    runtime.store.export(target/'trace.jsonl')
    if (runtime.store.root/'reports').exists():shutil.copytree(runtime.store.root/'reports',target/'reports',dirs_exist_ok=True)
    db=runtime._tools(state).effects
    effects={'tasks':[list(x) for x in db.execute('SELECT id,revision,status FROM task ORDER BY id')],
             'receipts':[list(x) for x in db.execute('SELECT idem,receipt FROM receipts ORDER BY idem')]}
    atomic_json(target/'effects.json',effects)
    atomic_json(target/'verification.json',verify(runtime.store,runtime.project))


def verify_export(bundle:Path,anchors:Path,project:Path):
    try:
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);store=Store(root,anchors)
            try:
                for line in (bundle/'trace.jsonl').read_text().splitlines():
                    value=json.loads(line);h=value.pop('hash')
                    store.db.execute('INSERT INTO events VALUES(?,?,?)',(value['seq'],canonical(value),h))
                state=json.loads((bundle/'checkpoint.json').read_text())
                store.db.execute('INSERT INTO head VALUES(1,?)',(canonical(state),))
                if (bundle/'reports').exists():shutil.copytree(bundle/'reports',root/'reports')
                effects=json.loads((bundle/'effects.json').read_text())
                db=sqlite3.connect(root/'effects.sqlite')
                db.executescript('CREATE TABLE task(id TEXT PRIMARY KEY,revision INTEGER,status TEXT);CREATE TABLE receipts(idem TEXT PRIMARY KEY,receipt TEXT);')
                db.executemany('INSERT INTO task VALUES(?,?,?)',effects['tasks']);db.executemany('INSERT INTO receipts VALUES(?,?)',effects['receipts']);db.commit();db.close()
                return verify(store,project)
            finally:store.close()
    except (ValueError,KeyError,OSError,sqlite3.Error):return {'verdict':'NOT_VERIFIED','reason':'invalid_export'}
