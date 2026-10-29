"""Offline byte comparison with the exact candidate archive committed in PR11."""
import hashlib
import json
from pathlib import Path
import zipfile

def require(condition, code):
    # Python -O and PYTHONOPTIMIZE must never remove security checks.
    if not condition:
        raise ValueError(code)


root = Path(__file__).resolve().parent
pins = json.loads((root / 'source-pins.json').read_text())
provenance = pins['source_provenance']
require(pins['core_candidate'] == 'eafd75c9243c12657255564cabdf3642b0ac8dbe', 'candidate_commit')
require(provenance['candidate_archive_path'] == 'p0-security-remediation/GPT-MAX-P1-SOURCE-WRITE-REVIEW-2026-10-28.zip', 'candidate_archive_path')
require(provenance['candidate_archive_sha256'] == '0c251edc82aa39fb3c5b2884a200e021817943a2c6627bda5f36b4d4b3d3a468', 'candidate_archive_hash')
require(provenance['candidate_manifest_sha256'] == '2d54ce7680d4f8d403754a74cdbc9e4d83f81dc5bd1ece736cf8fdb010bca4cc', 'candidate_manifest_hash')
archive = root.parent / provenance['candidate_archive_path']
digest = lambda b: hashlib.sha256(b).hexdigest()
runtime_paths = sorted(path for path in pins['files'] if path.startswith('runtime/'))
# Exact reviewed closure: 60 original runtime files plus schema and two test files.
require(digest('\n'.join(runtime_paths).encode()) == '25ffd564225c90a2a939e075303a48dff4335236acde5abcb5e63c71858efd80', 'runtime_manifest_closure')
require((root / 'runtime').is_dir() and not (root / 'runtime').is_symlink(), 'runtime_directory')
actual_paths = []
for entry in (root / 'runtime').rglob('*'):
    require(not entry.is_symlink(), 'runtime_symlink')
    require(entry.is_dir() or entry.is_file(), 'runtime_source_type')
    if entry.is_file():
        actual_paths.append(entry.relative_to(root).as_posix())
require(sorted(actual_paths) == runtime_paths, 'runtime_disk_closure')
require(digest(archive.read_bytes()) == provenance['candidate_archive_sha256'], 'candidate_archive_hash')
matched = 0
historical_locks = 0
with zipfile.ZipFile(archive) as z:
    manifest_bytes = z.read('SOURCE-MANIFEST.json')
    require(digest(manifest_bytes) == provenance['candidate_manifest_sha256'], 'candidate_manifest_hash')
    manifest = json.loads(manifest_bytes)
    require(manifest['candidate_commit'] == pins['core_candidate'], 'candidate_commit')
    for path, pin in pins['files'].items():
        if not path.startswith('runtime/'):
            continue
        require(pin.get('core_path') == path[len('runtime/'):], 'runtime_core_path:' + path)
        actual = (root / path).read_bytes()
        require(digest(actual) == pin['sha256'], 'runtime_source_bytes:' + path)
        if path.endswith('/requirements-sdk.lock'):
            # SDK is never loaded; this lock was omitted from the newer archive.
            old = root.parent / 'p0-security-remediation/GPT-MAX-P0-SDK-HARNESS-SOURCE-2026-10-28.zip'
            require(digest(old.read_bytes()) == '8e274445979065cd38ecb9aafa4b8e4b2782006ce738413e5033bdf9a3d0ab2c', 'historical_archive_hash')
            with zipfile.ZipFile(old) as previous:
                require(actual == previous.read(path), 'historical_sdk_lock:' + path)
            historical_locks += 1
            continue
        name = 'candidate/' + pin['core_path']
        source = z.read(name)
        require(digest(source) == manifest['files'][name]['sha256'], 'archive_source_bytes:' + name)
        require(actual == source, 'candidate_source_bytes:' + path)
        if pin['source_equivalence'] == 'exact':
            require(digest(source) == pin['core_source_sha256'], 'core_source_hash:' + path)
        else:
            # Both packages deliberately deny release, omitting owner identity.
            require(path == 'runtime/worker/release-approval.mjs', 'privacy_derivative_path')
            require(pin['source_equivalence'] == 'explicit_fail_closed_privacy_derivative', 'privacy_derivative_kind')
            require(manifest['excluded'][0]['original_sha256'] == pin['core_source_sha256'], 'privacy_original_hash')
        matched += 1
require(matched == 62 and historical_locks == 1, 'source_comparison_counts')
print(json.dumps({'status': 'PASS_ARCHIVE_SOURCE_BYTES', 'candidate': pins['core_candidate'],
                  'matched_candidate_files': matched, 'historical_sdk_lock': historical_locks,
                  'independent_core_checkout': False, 'real_owner_attestation': False}))
