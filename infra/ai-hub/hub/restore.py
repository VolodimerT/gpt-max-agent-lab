"""Restore ONLY into an empty isolated stack. Caller stops API/worker first."""
import hashlib
import json
import os
import sys
import tarfile
from pathlib import Path

def validate_archive(root):
    manifest=json.loads((root/'SHA256.json').read_text())
    if set(manifest)!={'database.dump','runtime.tar','images.json'}:raise ValueError('backup_manifest')
    for name,sha in manifest.items():
        h=hashlib.sha256()
        with (root/name).open('rb') as f:
            for block in iter(lambda:f.read(1048576),b''):h.update(block)
        if h.hexdigest()!=sha:raise ValueError('backup_checksum')
    with tarfile.open(root/'runtime.tar') as tar:
        total=0;count=0
        for entry in tar:
            count+=1;total+=entry.size
            path=Path(entry.name)
            if count>100000 or total>2*1024**3:raise ValueError('backup_limit')
            if not path.parts or path.parts[0]!='tasks' or path.is_absolute() or '..' in path.parts or not (entry.isfile() or entry.isdir()):raise ValueError('unsafe_archive')

def extract(root,state):
    validate_archive(root)
    target=state/'tasks'
    if target.exists() and any(target.iterdir()):raise ValueError('restore_target_not_empty')
    with tarfile.open(root/'runtime.tar') as tar:tar.extractall(state,filter='data')

if __name__=='__main__':
    root=Path(sys.argv[1]);validate_archive(root)
    # PostgreSQL restore is performed separately by the operator, into an empty DB.
    extract(root,Path('/state'))
