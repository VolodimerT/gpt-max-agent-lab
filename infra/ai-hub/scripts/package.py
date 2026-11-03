"""Curated source/review ZIP; no Git history, secrets, task databases or backups.
Run after committing delivery evidence: python scripts/package.py /new/output.zip
"""
import hashlib
import json
import subprocess
import sys
import zipfile
from pathlib import Path

root=Path(__file__).resolve().parents[3]
target=Path(sys.argv[1]).resolve()
if target.exists():raise SystemExit('refuse_existing_package')
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
tracked=subprocess.check_output(['git','ls-files','-z'],cwd=root).decode().split('\0')
def include(name):
    p=Path(name)
    if not name or p.suffix in {'.db','.sqlite','.dump','.tar','.zip','.gz','.pyc','.key','.pem'} or '__pycache__' in p.parts:return False
    if name.startswith('infra/ai-hub/'):return True
    if name.startswith('agent-engine-a1/'):
        part=p.parts[1]
        return part in {'a1','fixtures','tests','tests_sdk'} or len(p.parts)==2 and p.name in {'README.md','requirements.lock','sdk-source.json','validate.py'}
    if name.startswith('android-control-a3/'):
        return len(p.parts)==2 and (p.suffix in {'.py','.js','.mjs','.cjs'} or p.name=='README.md')
    if p.parts[0] in {'ci','bridge'}:return p.suffix=='.py'
    if name.startswith('.github/workflows/'):return True # original manual-only fixtures; never dispatch/register
    return name in {'requirements.lock','SHA256SUMS','README.md','BRIDGE-CANDIDATE.md','LIFECYCLE-CANDIDATE.md','lab-policy.json','source-manifest.json','evidence/first-sdk-smoke.json','evidence/lifecycle-sdk-pass.json'}
files={name:(root/name).read_bytes() for name in sorted(tracked) if include(name)}
if not files:raise SystemExit('empty_package')
# Legacy verifier checks its original full checksum closure, including root docs.
# These are historical policy fixtures; H1's own manifest/docs live under infra/ai-hub.
for line in files['SHA256SUMS'].decode().splitlines():
    sha,name=line.split('  ',1)
    if name not in files or hashlib.sha256(files[name]).hexdigest()!=sha:raise SystemExit('legacy_closure_missing_or_changed:'+name)
files['H1-START-HERE.md']=b'# GPT MAX H1 LAB deployment candidate\n\nStart with [H1 install, security boundaries and rollback](infra/ai-hub/README.md) and [actual test results](infra/ai-hub/TEST-RESULTS.md).\n\nRoot README/SHA256SUMS/source-manifest are unchanged historical policy fixtures required by legacy tests, not current production or H1 authority. PACKAGE-MANIFEST and infra/ai-hub/source-manifest identify this package. No production deployment or live provider is enabled.\n'
# Screen against this mission's disposable credentials without printing any value.
test_values=[]
for private in Path('/tmp').glob('gptmax-h1-*private*/**/*'):
    if private.is_file() and private.name in {'owner-token','other-token','db-admin','db-app','redis'}:
        value=private.read_bytes().strip()
        if len(value)>=32:test_values.append(value)
for name,value in files.items():
    if any(token in value for token in test_values):raise SystemExit('credential_in_package:'+name)
manifest={'format':'gptmax.h1.source-package.v1','source_commit':head,
          'base':'186b3052a9bbf2050d907edbf46338507a69c9e7',
          'authority':'LAB deployment candidate; not canonical production Core',
          'excluded':['Git history','real credentials','private configs','DB/WAL/SHM','runtime memory/task dumps','backup TAR/dumps','wheel/vendor binaries','historical Core archives'],
          'files':{name:hashlib.sha256(value).hexdigest() for name,value in files.items()}}
target.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(target,'x',compression=zipfile.ZIP_DEFLATED) as z:
    for name,value in files.items():
        info=zipfile.ZipInfo(name,date_time=(1980,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED
        info.external_attr=0o100644<<16
        z.writestr(info,value)
    z.writestr('PACKAGE-MANIFEST.json',json.dumps(manifest,indent=2,sort_keys=True)+'\n')
with zipfile.ZipFile(target) as z:
    if z.testzip() is not None:raise SystemExit('zip_crc_failed')
    for name,sha in manifest['files'].items():
        if hashlib.sha256(z.read(name)).hexdigest()!=sha:raise SystemExit('zip_hash_failed')
sha=hashlib.sha256(target.read_bytes()).hexdigest()
target.with_suffix('.zip.sha256').write_text(sha+'  '+target.name+'\n')
target.with_suffix('.files.txt').write_text('\n'.join(sorted(files))+'\nPACKAGE-MANIFEST.json\n')
print(json.dumps({'path':str(target),'sha256':sha,'source_commit':head,'files':len(files)+1,'crc_and_hashes':'PASS','disposable_credentials_screened':len(test_values)}))
