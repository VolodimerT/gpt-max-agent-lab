"""Offline archive -> exact PR13 delta -> reviewed P07 delta; NEVER full Core proof."""
import hashlib, json, pathlib, subprocess, tempfile, zipfile
root = pathlib.Path(__file__).resolve().parent
digest = lambda b: hashlib.sha256(b).hexdigest()
def require(value, code):
    if not value:
        raise ValueError(code)
pins = json.loads((root/'source-pins.json').read_text())
p = pins['source_provenance']
require(pins['core_candidate']=='p07-partial-closure-sha256:869b64065856bff03ee417c14dc0f9841b7cbab3a11e9476ef8e0c28349730fc','candidate_commit')
require(pins.get('full_core_git_verified') is False,'partial_source_boundary')
require(p['candidate_archive_path']=='p0-security-remediation/GPT-MAX-P1-SOURCE-WRITE-REVIEW-2026-10-28.zip','candidate_archive_path')
require(p['candidate_archive_sha256']=='0c251edc82aa39fb3c5b2884a200e021817943a2c6627bda5f36b4d4b3d3a468','candidate_archive_hash')
require(p['candidate_manifest_sha256']=='2d54ce7680d4f8d403754a74cdbc9e4d83f81dc5bd1ece736cf8fdb010bca4cc','candidate_manifest_hash')
paths=sorted(n for n in pins['files'] if n.startswith('runtime/'))
require(digest('\n'.join(paths).encode())=='c6e0215b9deef2eb2abf7d8623aedce2508fc76b55299152cc4dd01cbf1ac6b5','runtime_manifest_closure')
require((root/'runtime').is_dir() and not (root/'runtime').is_symlink(),'runtime_directory')
actual=[]
for f in (root/'runtime').rglob('*'):
    require(not f.is_symlink(),'runtime_symlink')
    require(f.is_dir() or f.is_file(),'runtime_source_type')
    if f.is_file():actual.append(f.relative_to(root).as_posix())
require(sorted(actual)==paths,'runtime_disk_closure')
for name in paths:
    pin=pins['files'][name]
    require(pin.get('core_path')==name.removeprefix('runtime/'),'runtime_core_path:'+name)
    require(digest((root/name).read_bytes())==pin['sha256'],'runtime_source_bytes:'+name)
provenance=root/'provenance'
for name,sha in [('pr13.delta.patch','f3414de5c2e672b43ac4a2d5dd294d83a975a4c00b87229ab84a3568ad52385c'),('pr13-source-pins.json','86a3bf640de11b04b88d89244962e62a0104e98c2c9767bd0a468ee363bbc88e'),('p07.delta.patch','5d2732fa8cee95720b7603535cd6617d4937bc0746400aadbe8d7bdf92bd772b')]:
    require(digest((provenance/name).read_bytes())==sha,'reviewed_provenance:'+name)
archive=root.parent/p['candidate_archive_path']
require(digest(archive.read_bytes())==p['candidate_archive_sha256'],'candidate_archive_hash')
old=root.parent/'p0-security-remediation/GPT-MAX-P0-SDK-HARNESS-SOURCE-2026-10-28.zip'
require(digest(old.read_bytes())=='8e274445979065cd38ecb9aafa4b8e4b2782006ce738413e5033bdf9a3d0ab2c','historical_archive_hash')
with tempfile.TemporaryDirectory(prefix='p07-source-pipeline-') as d:
    target=pathlib.Path(d)
    def put(name,data):
        dest=target/name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(data)
    with zipfile.ZipFile(archive) as z:
        raw=z.read('SOURCE-MANIFEST.json')
        require(digest(raw)==p['candidate_manifest_sha256'],'candidate_manifest_hash')
        manifest=json.loads(raw)
        require(manifest['candidate_commit']=='eafd75c9243c12657255564cabdf3642b0ac8dbe','archive_candidate_reference')
        names=[n for n in z.namelist() if n.startswith('candidate/') and not n.endswith('/')]
        require(len(names)==79,'archive_partial_closure')
        for name in names:
            data=z.read(name);require(digest(data)==manifest['files'][name]['sha256'],'archive_source_bytes:'+name)
            put(name.removeprefix('candidate/'),data)
    subprocess.run(['git','apply','--check',str(provenance/'pr13.delta.patch')],cwd=target,check=True)
    subprocess.run(['git','apply',str(provenance/'pr13.delta.patch')],cwd=target,check=True)
    with zipfile.ZipFile(old) as z:
        put('experimental/protected-execution/requirements-sdk.lock',z.read('runtime/experimental/protected-execution/requirements-sdk.lock'))
    workflow=(provenance/'sdk-transport-workflow.candidate.json').read_bytes()
    require(digest(workflow)=='45b217a926dec6b5a88e8d49a07ca0069eab9d887c32878503025de1c0005f40','carried_workflow')
    put('experimental/protected-execution/sdk-transport-workflow.candidate.json',workflow)
    upstream=json.loads((provenance/'pr13-source-pins.json').read_text())
    for name,expected in upstream['files'].items():
        require(digest((target/name).read_bytes())==expected,'pr13_source_bytes:'+name)
    subprocess.run(['git','apply','--check',str(provenance/'p07.delta.patch')],cwd=target,check=True)
    subprocess.run(['git','apply',str(provenance/'p07.delta.patch')],cwd=target,check=True)
    corrected={f.relative_to(target).as_posix():digest(f.read_bytes()) for f in sorted(target.rglob('*')) if f.is_file()}
    require(digest(json.dumps(corrected,sort_keys=True,separators=(',',':')).encode())=='869b64065856bff03ee417c14dc0f9841b7cbab3a11e9476ef8e0c28349730fc','corrected_source_fingerprint')
    require(sorted('runtime/'+n for n in corrected)==paths,'pipeline_runtime_closure')
    for name,expected in corrected.items():
        require(digest((root/'runtime'/name).read_bytes())==expected,'corrected_source_bytes:'+name)
print(json.dumps({'status':'PASS_PARTIAL_SOURCE_PIPELINE','runtime_files':len(paths),
                 'full_core_git_verified':False,'full_regression_status':'FULL_REGRESSION_BLOCKED'}))
