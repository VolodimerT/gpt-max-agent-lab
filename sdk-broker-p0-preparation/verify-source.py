"""Offline byte comparison with the exact candidate archive committed in PR11."""
import hashlib
import json
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parent
pins = json.loads((root / 'source-pins.json').read_text())
provenance = pins['source_provenance']
archive = root.parent / provenance['candidate_archive_path']
digest = lambda b: hashlib.sha256(b).hexdigest()
assert digest(archive.read_bytes()) == provenance['candidate_archive_sha256']
matched = 0
with zipfile.ZipFile(archive) as z:
    manifest_bytes = z.read('SOURCE-MANIFEST.json')
    assert digest(manifest_bytes) == provenance['candidate_manifest_sha256']
    manifest = json.loads(manifest_bytes)
    assert manifest['candidate_commit'] == pins['core_candidate']
    for path, pin in pins['files'].items():
        if 'core_path' not in pin:
            continue
        actual = (root / path).read_bytes()
        assert digest(actual) == pin['sha256'], path
        if path.endswith('/requirements-sdk.lock'):
            # SDK is never loaded; this lock was omitted from the newer archive.
            old = root.parent / 'p0-security-remediation/GPT-MAX-P0-SDK-HARNESS-SOURCE-2026-10-28.zip'
            with zipfile.ZipFile(old) as previous:
                assert actual == previous.read(path), path
            continue
        name = 'candidate/' + pin['core_path']
        source = z.read(name)
        assert digest(source) == manifest['files'][name]['sha256'], name
        assert actual == source, path
        if pin['source_equivalence'] == 'exact':
            assert digest(source) == pin['core_source_sha256'], path
        else:
            # Both packages deliberately deny release, omitting owner identity.
            assert path == 'runtime/worker/release-approval.mjs'
            assert pin['source_equivalence'] == 'explicit_fail_closed_privacy_derivative'
            assert manifest['excluded'][0]['original_sha256'] == pin['core_source_sha256']
        matched += 1
print(json.dumps({'status': 'PASS_ARCHIVE_SOURCE_BYTES', 'candidate': pins['core_candidate'],
                  'matched_candidate_files': matched, 'historical_sdk_lock': 1,
                  'independent_core_checkout': False, 'real_owner_attestation': False}))
