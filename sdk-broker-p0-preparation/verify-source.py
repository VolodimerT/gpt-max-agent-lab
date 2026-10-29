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
archive = root.parent / provenance['candidate_archive_path']
digest = lambda b: hashlib.sha256(b).hexdigest()
require(digest(archive.read_bytes()) == provenance['candidate_archive_sha256'], 'candidate_archive_hash')
matched = 0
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
            with zipfile.ZipFile(old) as previous:
                require(actual == previous.read(path), 'historical_sdk_lock:' + path)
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
print(json.dumps({'status': 'PASS_ARCHIVE_SOURCE_BYTES', 'candidate': pins['core_candidate'],
                  'matched_candidate_files': matched, 'historical_sdk_lock': 1,
                  'independent_core_checkout': False, 'real_owner_attestation': False}))
