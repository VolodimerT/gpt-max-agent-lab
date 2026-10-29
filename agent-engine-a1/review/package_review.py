from pathlib import Path
from io import BytesIO
import argparse,hashlib,json,subprocess,zipfile
parser=argparse.ArgumentParser();parser.add_argument('--repo',required=True);parser.add_argument('--output',required=True);args=parser.parse_args()
repo=Path(args.repo).resolve();out=Path(args.output).resolve();out.mkdir(parents=True,exist_ok=True)
base='c4040a9a254c46f8f782ed33182a05ee0040de85';payload='502503c36472742aacff388a8c2d83dd10aa3f9b'
def git(*args):return subprocess.check_output(['git','-C',str(repo),*args])
assert git('merge-base',base,payload).decode().strip()==base
names=git('ls-tree','-r','--name-only',payload,'agent-engine-a1').decode().splitlines()
files={name:git('show',f'{payload}:{name}') for name in names}
listed=files['agent-engine-a1/FILES.txt'].decode().splitlines();assert sorted('agent-engine-a1/'+n for n in listed)==sorted(names)
for line in files['agent-engine-a1/SHA256SUMS'].decode().splitlines():
 digest,name=line.split('  ',1);assert hashlib.sha256(files['agent-engine-a1/'+name]).hexdigest()==digest
assert all('/__pycache__/' not in n and '.sqlite' not in n and not n.endswith(('.db','.pem','.key','.pyc')) for n in names)
code_paths=['agent-engine-a1/a1','agent-engine-a1/tests','agent-engine-a1/tests_sdk','agent-engine-a1/validate.py','agent-engine-a1/requirements.lock','agent-engine-a1/sdk-source.json','agent-engine-a1/.gitignore']
files['A11-CODE.patch']=git('diff','--binary',base,payload,'--',*code_paths)
metadata={'format':'gptmax.a11.review-package.v1','payload_commit':payload,'tested_implementation_commit':'0a26adb01dfe6646d400aa069d8a3db42f1dd821','base_commit':base,'payload_subtree':git('rev-parse',payload+':agent-engine-a1').decode().strip(),'base_pr':15,'upstream_pr_heads':json.loads(files['agent-engine-a1/A11-PROVENANCE.json'])['inspected_pr_heads'],'files_from_git':len(names),'inner_manifest_sha256':hashlib.sha256(files['agent-engine-a1/SHA256SUMS']).hexdigest(),'purpose':'independent changed-area review of one canonical engine; no production or owner acceptance','contains_user_data':False,'sdk_evidence':'real official Runner with ScriptedModel, synthetic inputs only, provider_calls=0','patch_scope':'only source/tests/SDK lock and validator; apply to exact base with git apply --check; full source/docs/evidence provided separately'}
files['REVIEW-METADATA.json']=(json.dumps(metadata,indent=2)+'\n').encode()
files['README-FOR-REVIEW.md']=b'''# GPT MAX A1.1 independent review\n\nStart with REVIEW-METADATA.json and agent-engine-a1/HANDOFF.md.\nThe agent-engine-a1/ payload is an exact export of the pinned Git subtree.\nInspect QA01-05 changes and their tests; original QA markdown was unavailable.\nVerify PACKAGE-SHA256SUMS, then agent-engine-a1/SHA256SUMS before execution.\nREADME.md documents local and actual pinned SDK commands (no provider/key).\nVALIDATION.md distinguishes 80 unit tests, same80 optimized, 16 SDK tests,\n8 demos, known negative exits and old development failures.\nCurrent traces/anchors are in evidence/a11/release/; other evidence is historical.\nA11-CODE.patch applies only source/tests/lock/validator to exact PR15 base.\nNo production integration, independent-owner proof or live truth is claimed.\nCORE-INTEGRATION.md records P0.7 gates; Broker SECURITY_HOLD remains.\n\nPackaged synthetic anchors are for reproducing tests, not independent roots.\nObtain the ZIP digest/commit out of band before relying on this package.\n'''
files['PACKAGE-FILES.txt']=('\n'.join(sorted(set(files)|{'PACKAGE-FILES.txt','PACKAGE-SHA256SUMS'}))+'\n').encode()
files['PACKAGE-SHA256SUMS']=''.join(hashlib.sha256(v).hexdigest()+'  '+k+'\n' for k,v in sorted(files.items())).encode()
def build():
 b=BytesIO()
 with zipfile.ZipFile(b,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for name,data in sorted(files.items()):
   info=zipfile.ZipInfo(name,(2026,10,29,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.create_system=3;info.external_attr=0o100644<<16;z.writestr(info,data,compresslevel=9)
 return b.getvalue()
one=build();two=build();assert one==two
path=out/'GPT-MAX-A11-CANONICAL-REVIEW.zip';path.write_bytes(one)
sha=hashlib.sha256(one).hexdigest();artifact={**metadata,'zip_name':path.name,'zip_sha256':sha,'zip_bytes':len(one),'zip_files':len(files),'repeated_exports_byte_identical':True}
(out/'artifact.json').write_text(json.dumps(artifact,indent=2)+'\n');(out/'SHA256SUMS').write_text(sha+'  '+path.name+'\n');(out/'FILES.txt').write_text('\n'.join(sorted(files))+'\n')
print(json.dumps({'zip':str(path),'sha256':sha,'files':len(files),'bytes':len(one),'payload_commit':payload},indent=2))
