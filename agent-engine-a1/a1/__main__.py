import argparse
import json
import sys
from pathlib import Path
from .contracts import Denied, IntegrityError, Limits, canonical,error_code
from .runtime import Runtime
from .sdk import status as sdk_status
from .verifier import verify

PROJECT=Path(__file__).resolve().parents[1]

class SafeParser(argparse.ArgumentParser):
    def error(self,message):raise Denied('invalid_arguments')


def main(argv=None):
    p=SafeParser(description='GPT MAX A1 isolated local agent engine')
    p.add_argument('command',choices=['plan','run','status','checkpoint','resume','cancel','verify','request-tool','demo','sdk-status','verify-export'])
    p.add_argument('--goal');p.add_argument('--run-dir',type=Path,default=PROJECT/'.runs/current')
    p.add_argument('--anchors',type=Path,default=PROJECT/'.runs/anchors-current')
    p.add_argument('--project',type=Path,default=PROJECT)
    p.add_argument('--operation');p.add_argument('--call-id');p.add_argument('--decision',choices=['accept_local_receipt'])
    p.add_argument('--trace',type=Path);p.add_argument('--output',type=Path)
    p.add_argument('--sdk-root',type=Path,help='Explicit pinned SDK source; synthetic ScriptedModel only')
    try:args=p.parse_args(argv)
    except Denied:print(canonical({'error':'invalid_arguments','result_status':'RESULT_NOT_VERIFIED'}));return 4
    if args.command=='sdk-status':print(canonical(sdk_status()));return 0
    if args.command=='verify-export':
        from .artifacts import verify_export
        if not args.output:print(canonical({'error':'invalid_arguments','result_status':'RESULT_NOT_VERIFIED'}));return 4
        result=verify_export(args.output,args.anchors,args.project);print(canonical(result));return 0 if result['verdict']=='VERIFIED' else 4
    if args.command=='demo':
        from .demos import demos
        try:return demos(args.output or PROJECT/'.runs/demos',sdk_root=args.sdk_root)
        except Exception as e:print(canonical({'error':error_code(e),'result_status':'RESULT_NOT_VERIFIED'}));return 4
    rt=None
    try:
        dispatcher=None
        if args.sdk_root is not None and args.command in ('plan','run','resume'):
            from .sdk import SDKDispatcher
            dispatcher=SDKDispatcher(args.sdk_root)
        rt=Runtime(args.project,args.run_dir,args.anchors,dispatcher=dispatcher)
        if args.command=='plan':
            if not args.goal:p.error('--goal required')
            result=rt.create(args.goal)
        elif args.command=='run':
            if not rt.store.load():
                if not args.goal:p.error('--goal required for a new task')
                rt.create(args.goal)
            result=rt.run()
        elif args.command=='status':result=rt.store.check()
        elif args.command=='checkpoint':
            state=rt.store.check();result={'checkpoint_status':'CHECKPOINT_VALID','result_status':'NOT_EVALUATED','state':state['state'],'intent_hash':state['intent_hash']}
        elif args.command=='cancel':result=rt.cancel()
        elif args.command=='verify':result=verify(rt.store,args.project)
        elif args.command=='request-tool':
            if not args.operation:p.error('--operation required')
            result=rt.deny_proposal(args.operation)
        elif args.command=='resume':
            if args.decision:
                if not args.call_id:p.error('--call-id required')
                rt.manual_resume(args.call_id,args.decision)
            result=rt.run()
        if args.trace:rt.store.export(args.trace)
        print(canonical(result))
        if args.command=='checkpoint':return 0
        if result.get('verdict')=='NOT_VERIFIED':return 4
        return {'COMPLETED':0,'PLANNED':0,'CREATED':0,'BLOCKED':2,'WAITING_APPROVAL':3,'INDETERMINATE':5,'FAILED':1,'CANCELLED':6}.get(result.get('state'),0)
    except (Denied,IntegrityError) as e:
        print(canonical({'error':error_code(e),'verdict':'NOT_VERIFIED','result_status':'RESULT_NOT_VERIFIED','sdk_status':'SDK_NOT_RUN'}));return 4
    except Exception:
        print(canonical({'error':'runtime_failure','verdict':'NOT_VERIFIED','result_status':'RESULT_NOT_VERIFIED'}));return 4
    finally:
        if rt is not None:rt.close()

if __name__=='__main__':sys.exit(main())
