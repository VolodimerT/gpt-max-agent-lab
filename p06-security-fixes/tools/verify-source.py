#!/usr/bin/env python3
"""Verify this reviewed derivative and apply its scoped delta to the available base."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

root = Path(__file__).resolve().parent.parent
args = argparse.ArgumentParser()
args.add_argument('--baseline', type=Path, required=True)
a = args.parse_args()
pins = json.loads((root / 'source-pins.json').read_text())
base = json.loads((root / 'base-source-manifest.json').read_text())
sha = lambda b: hashlib.sha256(b).hexdigest()
def require(condition, message):
    if not condition:
        raise SystemExit(message)
require(pins['lab_base'] == '6752f88364a8719c3ca9532b5682211b8279992b', 'wrong Lab base')
require(pins['core_base_reference'] == 'eafd75c9243c12657255564cabdf3642b0ac8dbe', 'wrong referenced Core')
require(len(base['files']) == 79, 'base closure must contain all 79 available paths')
extras = {'drizzle/0005_replace_guards.sql', 'test/p06-immutability.test.mjs', 'test/p06-history.test.mjs', 'test/p06-owner-default.test.mjs', 'test/p06/immutability-fixture.mjs', 'test/p06/history-fixture.mjs', 'experimental/protected-execution/requirements-sdk.lock', 'experimental/protected-execution/sdk-transport-workflow.candidate.json'}
require(set(pins['files']) == set(base['files']) | extras, 'incomplete or unexpected corrected source closure')
for name, expected in base['files'].items():
    file = a.baseline / name
    require(file.is_file() and not file.is_symlink() and sha(file.read_bytes()) == expected, 'base bytes differ: ' + name)
actual = {p.relative_to(root / 'core').as_posix() for p in (root / 'core').rglob('*') if p.is_file() and 'node_modules' not in p.parts and 'dist' not in p.parts}
require(actual == set(pins['files']), 'disk source closure differs from manifest')
for name, expected in pins['files'].items():
    file = root / 'core' / name
    require(not file.is_symlink() and sha(file.read_bytes()) == expected, 'corrected source bytes differ: ' + name)
require(sha((root / 'core.delta.patch').read_bytes()) == pins['delta_sha256'], 'delta hash differs')
with tempfile.TemporaryDirectory(prefix='gptmax-p06-patch-') as directory:
    target = Path(directory) / 'core'
    target.mkdir()
    for name in base['files']:
        (target / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(a.baseline / name, target / name)
    for mode in [['--check'], []]:
        subprocess.run(['git', 'apply', *mode, str(root / 'core.delta.patch')], cwd=target, check=True)
    carried = {x['path'] for x in json.loads((root / 'carried-source.json').read_text())}
    for name, expected in pins['files'].items():
        if name in carried:
            continue
        require((target / name).is_file() and sha((target / name).read_bytes()) == expected, 'patched bytes differ: ' + name)
print(json.dumps({'status': 'PASS_AVAILABLE_SOURCE_AND_SCOPED_DELTA', 'base_files': len(base['files']), 'corrected_files': len(pins['files']), 'patch_applied_and_bytes_verified': True, 'full_Core_Git_object_verified': False}, indent=2))
