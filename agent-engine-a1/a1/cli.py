import argparse
import asyncio
import json
from pathlib import Path
import sys
from .contracts import Denied, FixtureAdmission
from .evidence import LocalEvidence
from .runtime import Engine
from .store import Store
from .tools import FixtureTools
from .verifier import verify_operations


def main():
    p = argparse.ArgumentParser(description='Isolated GPT MAX A1; fixture tools only, no provider.')
    p.add_argument('command', choices=['plan', 'run', 'resume', 'cancel', 'verify'])
    p.add_argument('--db', type=Path, required=True)
    p.add_argument('--fixture', type=Path, required=True)
    p.add_argument('--goal', default='Проверь проект и его состояние CI')
    p.add_argument('--task-id', default='a1-local-task')
    p.add_argument('--lab-admit', action='store_true', help='Harness fixture admission; NOT owner approval')
    p.add_argument('--output', type=Path)
    p.add_argument('--crash-after', type=int, help='Lab-only process kill after N committed operations')
    args = p.parse_args()
    store = Store(args.db)
    try:
        adapter = FixtureTools(args.fixture)
        engine = Engine(store, adapter, FixtureAdmission(explicit=True) if args.lab_admit else None)
        if args.command in {'plan', 'run'}:
            task = engine.create(args.goal, task_id=args.task_id)
        else:
            task = store.get(args.task_id)
        if args.command in {'run', 'resume'}:
            task = asyncio.run(engine.run(task['id'], crash_after=args.crash_after))
        elif args.command == 'cancel':
            store.cancel(task['id'])
            # Running executor observes the flag; idle task can finish cancellation on resume.
            task = store.get(task['id'])
        elif args.command == 'verify':
            engine.checkpoint_check(task)
            verify_operations(adapter, store.operations(task['id']))
        if args.output:
            LocalEvidence(args.output).export(task, store.operations(task['id']), store.events(task['id']))
        print(json.dumps({'task_id': task['id'], 'state': task['state'], 'reason': task.get('reason'),
                          'operations': len(store.operations(task['id'])), 'turns': task['turns']}, ensure_ascii=False))
        return 0 if args.command in {'plan', 'cancel', 'verify'} or task['state'] == 'COMPLETED' else 2
    except Denied as exc:
        print(json.dumps({'error': str(exc)}))
        return 2
    finally:
        store.close()


if __name__ == '__main__':
    sys.exit(main())
