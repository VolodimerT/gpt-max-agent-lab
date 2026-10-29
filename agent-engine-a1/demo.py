"""Reproducible SDK A/B/C runs, including real process death + restart, no network."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

from a1.contracts import digest
from a1.evidence import LocalEvidence
from a1.sdk import load_sdk, source_hash
from a1.store import Store
from a1.tools import FixtureTools
from a1.verifier import verify_operations

ROOT = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def demo(work: Path, out: Path):
    work.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    load_sdk()  # fail visibly before claiming any SDK evidence
    transcript = []
    def cli(name, command, fixture, extra=()):
        args = [sys.executable, '-m', 'a1', command, '--db', str(work / (name + '.db')),
                '--fixture', str(ROOT / 'fixtures' / (fixture + '.json')),
                '--task-id', 'demo-' + name, '--output', str(out / name)] + list(extra)
        result = subprocess.run(args, capture_output=True, text=True, cwd=ROOT)
        transcript.append({'scenario': name, 'command': args, 'returncode': result.returncode,
                           'stdout': result.stdout, 'stderr': result.stderr})
        return result

    for scenario in 'abc':
        require(not (work / (scenario + '.db')).exists(), 'Use a fresh work directory; never overwrite prior execution.')
    a = cli('a', 'run', 'a', ['--lab-admit', '--goal', 'Проверь проект и состояние его CI'])
    require(a.returncode == 0, 'A SDK execution failed: ' + a.stdout + a.stderr)
    b = cli('b', 'run', 'b', ['--lab-admit', '--goal', 'Analyze project readiness and CI evidence'])
    require(b.returncode == 2, 'B must explicitly block missing CI')
    c = cli('c', 'run', 'c', ['--lab-admit', '--goal', 'Review project documentation and recent work', '--crash-after', '1'])
    require(c.returncode == 75, 'C must terminate the actual process after first receipt')
    store = Store(work / 'c.db')
    before = store.get('demo-c')
    before_op = store.operations('demo-c')[0]
    LocalEvidence(out / 'c-before-restart').export(before, store.operations('demo-c'), store.events('demo-c'))
    store.close()
    resumed = cli('c', 'resume', 'c')
    require(resumed.returncode == 0, 'C recovery failed: ' + resumed.stdout + resumed.stderr)
    summary = {'format': 'gptmax.a1.demonstrations.v1', 'source_sha256': source_hash(),
               'sdk_runtime_executed': True, 'real_llm_executed': False, 'provider_calls': 0,
               'production_integration': False, 'scenarios': {}}
    for name in 'abc':
        store = Store(work / (name + '.db'))
        task = store.get('demo-' + name)
        ops = store.operations(task['id'])
        events = store.events(task['id'])
        verify_operations(FixtureTools(ROOT / 'fixtures' / (name + '.json')), ops)
        observed = [e for e in events if e['kind'] == 'tool_observed']
        require(len(observed) == len(ops), 'Actual invocation evidence count')
        require(len({o['id'] for o in ops}) == len(ops), 'Unique operation IDs')
        summary['scenarios'][name] = {'state': task['state'], 'verification': task['report']['verification'],
            'tools': [o['tool'] for o in ops], 'operations': len(ops), 'sdk_model_calls': len(task['sdk_model_calls']),
            'gaps': task['report']['gaps'], 'operation_ids': [o['id'] for o in ops],
            'evidence_hashes': [o['evidence_hash'] for o in ops], 'plan_adjustments': task['plan_revisions']}
        if name == 'c':
            require(ops[0] == before_op, 'Committed receipt must remain byte-equivalent after restart')
            require(sum(e['payload']['tool'] == 'repository_status' for e in observed) == 1, 'Completed tool executed twice')
            summary['scenarios'][name]['recovery'] = {'terminated_process_exit': 75, 'resume_process_exit': 0,
                'before_state': before['state'], 'retained_operation_id': before_op['id'],
                'first_receipt_unchanged': True, 'repository_tool_invocations': 1}
        require(task['state'] == ('BLOCKED' if name == 'b' else 'COMPLETED'), 'Scenario outcome')
        store.close()
    (out / 'summary.json').write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')
    (out / 'processes.json').write_text(json.dumps(transcript, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--work', type=Path, required=True)
    p.add_argument('--output', type=Path, required=True)
    args = p.parse_args()
    demo(args.work.resolve(), args.output.resolve())
