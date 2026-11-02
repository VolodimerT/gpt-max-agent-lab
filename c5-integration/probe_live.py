"""Explicit host engineering READ proof, never canonical/protected dispatch."""
import argparse,json,re,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'agent-engine-a1'))
from a1.github_http import GitHubGET
from a1.github_trusted import TrustedGitHub,validate_receipt
from a1.contracts import REPO
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--standalone-read-confirmed',action='store_true');p.add_argument('--pr-head',required=True);a=p.parse_args()
 if not a.standalone_read_confirmed:p.error('explicit standalone read confirmation required')
 if not re.fullmatch('[a-f0-9]{40}',a.pr_head):p.error('full reviewed commit SHA required')
 transport=GitHubGET();adapter=TrustedGitHub(transport,authorized=True,transport_kind='host_read_only');records=[]
 for op,args in [('github.repository.read',{'repository':REPO}),('github.pull_request.read',{'repository':REPO,'number':22,'sha':a.pr_head})]:
  r=adapter.call(op,args);validate_receipt(op,args,r);records.append({k:r[k] for k in ('operation','uri','revision','sha256','receipt','observed_at')})
 print(json.dumps({'TRANSPORT_CONNECTED':True,'AGENT_LIVE_CONNECTED':False,'PROTECTED_EXECUTION_READY':False,'credential_supplied_by_code':False,'requests':60-transport.remaining,'records':records},indent=2))
