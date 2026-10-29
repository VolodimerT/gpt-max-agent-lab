from pathlib import Path
import argparse,hashlib,io,json,subprocess,zipfile
parser=argparse.ArgumentParser();parser.add_argument('--repo',required=True);parser.add_argument('--output',required=True);args=parser.parse_args()
repo=Path(args.repo).resolve();out=Path(args.output).resolve();out.mkdir(parents=True,exist_ok=True)
base='c085dea86ff38e70b813d7c4b39d2e9be981a02a';payload='23693f927ada9a881b4bc81067c0ab0e7c8ea19c'
def git(*args):return subprocess.check_output(['git','-C',str(repo),*args])
files={}
for n in git('ls-tree','-r','--name-only',payload,'agent-engine-a1').decode().splitlines():
 if n.startswith(('agent-engine-a1/review/','agent-engine-a1/review-a2/')):continue
 if '.sqlite' in n or n.endswith(('.pyc','.db','.pem','.key')):raise ValueError('excluded sensitive/runtime file')
 files[n]=git('show',payload+':'+n)
for line in files['agent-engine-a1/SHA256SUMS'].decode().splitlines():
 d,n=line.split('  ',1);assert hashlib.sha256(files['agent-engine-a1/'+n]).hexdigest()==d,n
files['A2-CODE.patch']=git('diff','--binary',base,payload,'--','agent-engine-a1/a1','agent-engine-a1/tests','agent-engine-a1/validate_a2.py')
meta={'base':base,'payload_commit':payload,'tested_implementation':'bd2eef4ca7c4e736da8c14a549601e9a43133e57','live_status':'LIVE_NOT_CONNECTED','broker':'SECURITY_HOLD','engine_pin':'801e4f518d84ccf2c907726849b7769695ca6dec675dc9b0eca98848e86cfeda','tests':{'normal':102,'optimized_same_suite':102,'sdk':16,'a2_scenarios':11,'skips':0},'scope':'exact current agent-engine-a1 source/docs/evidence excluding historical review binaries; synthetic data only'}
files['REVIEW-METADATA.json']=(json.dumps(meta,indent=2)+'\n').encode()
files['README-FOR-REVIEW.md']=b'''# A2 source review\n\nStart: agent-engine-a1/A2-README.md, A2-CONTRACTS.md, A2-SOURCE.json.\nReview single Planner/Runtime/Verifier integration and journal-derived expansions.\nRead claims and receipts in evidence/a2/EXAMPLE-REPORT.json and scenarios/.\nReproduce offline with validate_a2.py; full SDK commands follow baseline README.\nVerify PACKAGE-SHA256SUMS then inner SHA256SUMS before running.\nCurrent logs include failed development attempts; all data is synthetic.\nLIVE_NOT_CONNECTED: no real project read success or independent owner proof.\nA2-CODE.patch applies to exact base; production/Broker remain unchanged.\n'''
files['PACKAGE-FILES.txt']=('\n'.join(sorted(set(files)|{'PACKAGE-FILES.txt','PACKAGE-SHA256SUMS'}))+'\n').encode()
files['PACKAGE-SHA256SUMS']=''.join(hashlib.sha256(v).hexdigest()+'  '+k+'\n' for k,v in sorted(files.items())).encode()
def build():
 b=io.BytesIO()
 with zipfile.ZipFile(b,'w') as z:
  for n,v in sorted(files.items()):
   i=zipfile.ZipInfo(n,(2026,10,29,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;i.external_attr=0o100644<<16;i.create_system=3;z.writestr(i,v,compresslevel=9)
 return b.getvalue()
one=build();assert one==build();name='GPT-MAX-A2-TRUSTED-TOOLS.zip';(out/name).write_bytes(one)
artifact={**meta,'zip_name':name,'sha256':hashlib.sha256(one).hexdigest(),'bytes':len(one),'files':len(files),'repeat_export_identical':True};(out/'artifact.json').write_text(json.dumps(artifact,indent=2)+'\n');print(json.dumps(artifact))
fresh=out/'fresh';fresh.mkdir()
with zipfile.ZipFile(io.BytesIO(one)) as z:z.extractall(fresh)
for line in (fresh/'PACKAGE-SHA256SUMS').read_text().splitlines():
 d,n=line.split('  ',1);assert hashlib.sha256((fresh/n).read_bytes()).hexdigest()==d
