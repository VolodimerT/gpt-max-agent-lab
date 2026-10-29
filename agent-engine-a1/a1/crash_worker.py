"""Engineering-only fault-injection subprocess. Never registered as an agent tool."""
import argparse
import json
import os
from pathlib import Path
from .runtime import Runtime


def main():
    p=argparse.ArgumentParser();p.add_argument('root',type=Path);p.add_argument('mode',choices=['after_report','unknown_report','unknown_status','read_intent']);p.add_argument('--sdk-root',type=Path);args=p.parse_args()
    def hook(event,state):
        step=state.get('inflight',{} ) or {}
        should=(args.mode=='after_report' and event=='tool_observation' and state['plan']['steps'][-2]['status']=='done')
        should|=(args.mode=='unknown_report' and event=='effect_before_checkpoint' and step.get('step_id')=='report')
        should|=(args.mode=='unknown_status' and event=='effect_before_checkpoint' and step.get('step_id')=='task_status')
        should|=(args.mode=='read_intent' and event=='tool_intent' and step.get('step_id')=='prs')
        if should:
            print(json.dumps({'process_id':os.getpid(),'fault':args.mode,'at_event':event,'durable_calls':state['usage']['calls']}),flush=True)
            os._exit(87)
    dispatcher=None
    if args.sdk_root is not None:
        from .sdk import SDKDispatcher
        dispatcher=SDKDispatcher(args.sdk_root)
    rt=Runtime(Path(__file__).resolve().parents[1],args.root/'run',args.root/'anchors',hook=hook,dispatcher=dispatcher)
    try:
        if not rt.store.load():rt.create('Analyze GitHub repository PR and CI',task_id='crash_demo')
        result=rt.run();print(json.dumps({'state':result['state']}),flush=True)
    finally:rt.close()

if __name__=='__main__':main()
