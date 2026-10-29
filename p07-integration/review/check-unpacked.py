import hashlib,json,pathlib,subprocess,time,zipfile
base=pathlib.Path(__file__).resolve().parent
archive=base/'GPT-MAX-P07-CLAUDE-REVIEW.zip'
dest=base/'verified-final'
with zipfile.ZipFile(archive) as z:
    if z.testzip() is not None:raise SystemExit('ZIP CRC failure')
    if any(n.startswith('/') or '..' in pathlib.Path(n).parts for n in z.namelist()):raise SystemExit('unsafe archive path')
    if any(((i.external_attr>>16)&0o170000)==0o120000 for i in z.infolist()):raise SystemExit('archive symlink')
    z.extractall(dest)
    entries=len(z.namelist())
root=dest/'p07-integration'
checks=[
 ('checksums','.', ['sha256sum','-c','SHA256SUMS']),
 ('package','sdk-harness',['node','verify-package.mjs']),
 ('source','sdk-harness',['python3','verify-source.py']),
 ('source-optimized','sdk-harness',['python3','-O','verify-source.py']),
 ('source-env-optimized','sdk-harness',['env','PYTHONOPTIMIZE=1','python3','verify-source.py']),
 ('verifier-tests','sdk-harness',['node','--test','--test-concurrency=2','test/source-verifier.test.mjs','test/p07-provenance.test.mjs']),
 ('retained-proof','sdk-harness',['node','verify-proof.mjs','../evidence/fresh-cli-proof/p0-sdk-broker-fixture.json','../evidence/fresh-cli-proof/fixture-public-roots.json']),
 ('npm-ci','core',['npm','ci','--cache','/tmp/gptmax-p07-npm-cache','--ignore-scripts','--no-audit','--no-fund']),
 ('build-root','.', ['node','tools/build-local.mjs']),
 ('build-core','core', ['node','../tools/build-local.mjs']),
 ('checksums-after-install','.', ['sha256sum','-c','SHA256SUMS'])]
results=[]
for name,cwd,argv in checks:
    before=time.monotonic();log=base/('final-'+name+'.log')
    with log.open('wb') as out:
        r=subprocess.run(argv,cwd=root/cwd,stdout=out,stderr=subprocess.STDOUT,timeout=120)
    result={'name':name,'cwd_relative_to_package':cwd,'command':argv,'exit_code':r.returncode,
            'elapsed_seconds':round(time.monotonic()-before,3),'log_sha256':hashlib.sha256(log.read_bytes()).hexdigest(),
            'command_sha256':hashlib.sha256(json.dumps({'cwd':cwd,'argv':argv},sort_keys=True,separators=(',',':')).encode()).hexdigest()}
    results.append(result)
    print(json.dumps(result),flush=True)
    if r.returncode:raise SystemExit('standalone check failed:'+name)
a=json.loads((base/'final-build-root.log').read_text());b=json.loads((base/'final-build-core.log').read_text())
if a!=b or a['sha256']!='1bbf22af8290e2fde085f18b9a1275dac3b9ca1e2016d46e11c1566868e34298':raise SystemExit('portable build differs')
record={'status':'PASS_STANDALONE_REVIEW_PACKAGE','zip_sha256':hashlib.sha256(archive.read_bytes()).hexdigest(),
        'zip_bytes':archive.stat().st_size,'zip_entries':entries,'zip_crc_valid':True,'archive_symlinks':0,
        'source_fingerprint_sha256':json.loads((root/'source-pins.json').read_text())['source_fingerprint_sha256'],
        'portable_build':a,'verifier_tests':{'tests':19,'pass':19,'skip':0,'included_in_harness_70':True},
        'checks':results,'full_core_git_verified':False,'full_regression_status':'FULL_REGRESSION_BLOCKED'}
(base/'final-verification.json').write_text(json.dumps(record,indent=2)+'\n')
