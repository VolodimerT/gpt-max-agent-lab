#!/usr/bin/env python3
"""Rebuild only P07 derivative artifacts. Never writes original PR namespaces."""
import hashlib, json, pathlib, shutil, subprocess, tempfile
root = pathlib.Path(__file__).resolve().parent
repo = root.parent
digest = lambda b: hashlib.sha256(b).hexdigest()
dump = lambda p, x: p.write_text(json.dumps(x, indent=2)+'\n')
def sources(base):
    return {p.relative_to(base).as_posix(): p.read_bytes() for p in sorted(base.rglob('*'))
            if p.is_file() and not set(p.relative_to(base).parts) & {'node_modules','__pycache__','dist'}}
before = sources(repo/'p06-security-fixes/core')
after = sources(root/'core')
with tempfile.TemporaryDirectory(prefix='p07-diff-') as d:
    d = pathlib.Path(d)
    def git(*args):
        return subprocess.check_output(['git',*args],cwd=d)
    git('init','-q')
    for name, data in before.items():
        p=d/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
    git('add','.')
    tree=git('write-tree').decode().strip()
    for name,data in after.items():
        p=d/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
    git('add','.')
    (root/'core.delta.patch').write_bytes(git('diff','--cached','--binary',tree))
files = {name:digest(data) for name,data in after.items()}
fingerprint = digest(json.dumps(files,sort_keys=True,separators=(',',':')).encode())
dump(root/'source-pins.json',{'format':'gptmax.p07.partial-core.v1',
 'lab_base':'fe994e698fe508b99eb9cb24e144d5d4ff5bdafc',
 'core_reference_not_verified':'eafd75c9243c12657255564cabdf3642b0ac8dbe',
 'full_core_git_verified':False,'full_regression_status':'FULL_REGRESSION_BLOCKED',
 'source_fingerprint_sha256':fingerprint,'delta_sha256':digest((root/'core.delta.patch').read_bytes()),'files':files})
h=root/'sdk-harness'
shutil.rmtree(h/'runtime')
for name,data in after.items():
    p=h/'runtime'/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
provenance=h/'provenance';provenance.mkdir(exist_ok=True)
for source,name in [(repo/'p06-security-fixes/core.delta.patch','pr13.delta.patch'),
                    (repo/'p06-security-fixes/source-pins.json','pr13-source-pins.json'),
                    (root/'core.delta.patch','p07.delta.patch'),
                    (repo/'p06-security-fixes/core/experimental/protected-execution/sdk-transport-workflow.candidate.json','sdk-transport-workflow.candidate.json')]:
    shutil.copyfile(source,provenance/name)
archive_dir=root/'p0-security-remediation';archive_dir.mkdir(exist_ok=True)
for name in ['GPT-MAX-P1-SOURCE-WRITE-REVIEW-2026-10-28.zip','GPT-MAX-P0-SDK-HARNESS-SOURCE-2026-10-28.zip']:
    shutil.copyfile(repo/'p0-security-remediation'/name,archive_dir/name)
candidate='p07-partial-closure-sha256:'+fingerprint
plan=json.loads((h/'preparation-plan.json').read_text())
plan['core_candidate']=candidate
plan['full_regression_status']='FULL_REGRESSION_BLOCKED'
dump(h/'preparation-plan.json',plan)
paths=sorted('runtime/'+name for name in after)
closure=digest('\n'.join(paths).encode())
for script in ['verify-package.mjs','verify-job.mjs']:
    p=h/script;s=p.read_text();s=s.replace('eafd75c9243c12657255564cabdf3642b0ac8dbe',candidate).replace('P07_CANDIDATE',candidate).replace('P07_CLOSURE',closure).replace('P07_FINGERPRINT',fingerprint);p.write_text(s)
# Exact reviewed patches/provenance are pinned inside verifier, not supplied by mutable metadata alone.
p=h/'verify-source.py';s=p.read_text()
for token,value in {'P07_CANDIDATE':candidate,'P07_CLOSURE':closure,'P07_FINGERPRINT':fingerprint,
                   'PR13_PATCH_SHA':digest((provenance/'pr13.delta.patch').read_bytes()),
                   'PR13_PINS_SHA':digest((provenance/'pr13-source-pins.json').read_bytes()),
                   'P07_PATCH_SHA':digest((provenance/'p07.delta.patch').read_bytes())}.items():s=s.replace(token,value)
p.write_text(s)
# Workflow tree prefix belongs to this new package; no workflow is registered by these fixtures.
for name in ['verify-job.mjs','test/preparation.test.mjs']:
    p=h/name;p.write_text(p.read_text().replace('sdk-broker-p0-preparation/','p07-integration/sdk-harness/'))
pins=json.loads((h/'source-pins.json').read_text())
pins['core_candidate']=candidate
pins['full_core_git_verified']=False
pins['source_provenance'].update({'corrected_source_kind':'archive-derived partial closure',
    'upstream_pr13_head':'fe994e698fe508b99eb9cb24e144d5d4ff5bdafc',
    'corrected_source_fingerprint_sha256':fingerprint,
    'full_regression_status':'FULL_REGRESSION_BLOCKED'})
pins['files']={}
names=set(sources(h))-{'source-pins.json','SHA256SUMS','verification.json'}
for name in sorted(names):
    if name.startswith('evidence/'):continue
    data=(h/name).read_bytes()
    pin={'sha256':digest(data),'git_blob':hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()}
    if name.startswith('runtime/'):
        pin.update({'core_path':name.removeprefix('runtime/'),'core_source_sha256':digest(data),'source_equivalence':'exact_p07_partial_closure'})
    pins['files'][name]=pin
dump(h/'source-pins.json',pins)
dump(h/'verification.json',{'status':'NOT_RUN_USE_P07_EVIDENCE','sdk_execution_authorized':False,
                          'full_regression_status':'FULL_REGRESSION_BLOCKED','runtime_files':len(paths)})
print(json.dumps({'partial_source_files':len(files),'fingerprint':fingerprint,'runtime_closure':closure}))
