"""Portable evidence export; verifier requires the separately retained anchor."""
import json
import shutil
import sqlite3
import tempfile
import re
from pathlib import Path
from .contracts import canonical, IntegrityError,Denied,ensure_safe
from .storage import Store
from .tools import atomic_json,read_confined
from .verifier import verify


def export(runtime,target:Path):
    state=runtime.store.check();reports=report_files(runtime.store.root,state)
    db=runtime._tools(state).effects
    effects={'tasks':[list(x) for x in db.execute('SELECT id,revision,status FROM task ORDER BY id')],
             'receipts':[list(x) for x in db.execute('SELECT idem,receipt FROM receipts ORDER BY idem')]}
    ensure_safe(effects,'unsafe_export')
    target.mkdir(parents=True,exist_ok=True);atomic_json(target/'checkpoint.json',state)
    runtime.store.export(target/'trace.jsonl')
    for name,raw in reports.items():
        (target/'reports').mkdir(exist_ok=True);(target/'reports'/name).write_bytes(raw)
    atomic_json(target/'effects.json',effects)
    atomic_json(target/'verification.json',verify(runtime.store,runtime.project))


def report_files(root,state):
    directory=root/'reports'
    if directory.is_symlink():raise Denied('report_directory_symlink')
    expected={s['call_id']+'.json' for s in (state.get('plan') or {}).get('steps',[]) if s['operation']=='evidence.write' and s['call_id']}
    result={}
    if directory.exists():
        for p in directory.iterdir():
            if p.name not in expected or not re.fullmatch(r'[a-f0-9]{32}\.json',p.name):raise Denied('unexpected_report_artifact')
            raw=read_confined(root,'reports/'+p.name);ensure_safe(json.loads(raw),'unsafe_report_export');result[p.name]=raw
    return result


def verify_export(bundle:Path,anchors:Path,project:Path):
    try:
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);store=Store(root,anchors)
            try:
                for line in read_confined(bundle,'trace.jsonl',4194304).decode().splitlines():
                    value=json.loads(line);h=value.pop('hash')
                    ensure_safe(value,'unsafe_trace_export')
                    store.db.execute('INSERT INTO events VALUES(?,?,?)',(value['seq'],canonical(value),h))
                state=json.loads(read_confined(bundle,'checkpoint.json',131072));ensure_safe(state,'unsafe_checkpoint_export')
                store.db.execute('INSERT INTO head VALUES(1,?)',(canonical(state),))
                for name,raw in report_files(bundle,state).items():
                    (root/'reports').mkdir(exist_ok=True);(root/'reports'/name).write_bytes(raw)
                effects=json.loads(read_confined(bundle,'effects.json',131072));ensure_safe(effects,'unsafe_effect_export')
                db=sqlite3.connect(root/'effects.sqlite')
                db.executescript('CREATE TABLE task(id TEXT PRIMARY KEY,revision INTEGER,status TEXT);CREATE TABLE receipts(idem TEXT PRIMARY KEY,receipt TEXT);')
                db.executemany('INSERT INTO task VALUES(?,?,?)',effects['tasks']);db.executemany('INSERT INTO receipts VALUES(?,?)',effects['receipts']);db.commit();db.close()
                return verify(store,project)
            finally:store.close()
    except (ValueError,KeyError,OSError,sqlite3.Error):return {'verdict':'NOT_VERIFIED','reason':'invalid_export'}
