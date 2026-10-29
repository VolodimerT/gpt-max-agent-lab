#!/usr/bin/env python3
"""Read-only source/test and PR12 compatibility inventory; emits hashes, never secret values."""
import hashlib, json, pathlib, subprocess, zipfile
root=pathlib.Path(__file__).resolve().parent.parent
repo=root.parent
sha=lambda b:hashlib.sha256(b).hexdigest()
git=lambda *args:subprocess.check_output(['git',*args],cwd=repo)
pins=json.loads((root/'source-pins.json').read_text())
upstream=json.loads((repo/'p06-security-fixes/source-pins.json').read_text())
tests={n:s for n,s in upstream['files'].items() if n.startswith('test/')}
unchanged=[n for n,s in tests.items() if sha((root/'core'/n).read_bytes())==s]
if len(unchanged)!=len(tests):raise SystemExit('old test source changed')
for n,s in pins['files'].items():
    if sha((root/'core'/n).read_bytes())!=s:raise SystemExit('source hash mismatch:'+n)
old={}
ref='a51d4d0136b9dd147fbde2b36f1ddb7256cf3d8e'
prefix='sdk-broker-p0-preparation/runtime/'
for path in git('ls-tree','-r','--name-only',ref,prefix).decode().splitlines():
    old[path.removeprefix(prefix)]=sha(git('show',ref+':'+path))
delta=[]
for name in sorted(set(old)|set(pins['files'])):
    a,b=old.get(name),pins['files'].get(name)
    if a!=b:delta.append({'path':name,'change':'added' if a is None else 'removed' if b is None else 'modified','pr12_sha256':a,'p07_sha256':b})
contracts=['experimental/protected-execution/'+n for n in ['contract.mjs','broker.mjs','routes.mjs','sdk-transport.mjs','sdk-child.py','requirements-sdk.lock','continuity-witness.mjs','execution-audit.mjs','audit-integrity.mjs']]
report={'upstream_pr13_head':'fe994e698fe508b99eb9cb24e144d5d4ff5bdafc','pr12_head':ref,
 'source_fingerprint_sha256':pins['source_fingerprint_sha256'],'source_files':len(pins['files']),
 'existing_pr13_test_and_fixture_files':len(tests),'unchanged_existing_test_and_fixture_files':len(unchanged),
 'new_test_files':sorted(n for n in pins['files'] if n.startswith('test/') and n not in upstream['files']),
 'pr12_runtime_files':len(old),'p07_runtime_files':len(pins['files']),
 'unchanged_contracts':{n:pins['files'][n] for n in contracts if old[n]==pins['files'][n]},
 'compatibility_delta':delta,'full_core_git_verified':False,'full_regression_status':'FULL_REGRESSION_BLOCKED',
 'archives':[{'path':str(p.relative_to(repo)),'sha256':sha(p.read_bytes()),'entries':len(zipfile.ZipFile(p).namelist())} for p in sorted((repo/'p0-security-remediation').glob('*.zip'))]}
print(json.dumps(report,indent=2))
