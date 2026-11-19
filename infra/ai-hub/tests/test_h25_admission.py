"""Deterministic DB scheduling model, not a PostgreSQL integration test."""
import contextlib
import importlib
import os
import sys
import threading
import types
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch


class AdmissionRace(unittest.TestCase):
    def test_distinct_keys_share_twenty_job_capacity(self):
        # Import the real service while replacing unavailable SQL driver only.
        # SQL row storage/transaction locks below model READ COMMITTED scheduling.
        driver = types.ModuleType('psycopg')
        rows = types.ModuleType('psycopg.rows'); rows.dict_row = None
        types_package = types.ModuleType('psycopg.types')
        json_driver = types.ModuleType('psycopg.types.json'); json_driver.Jsonb = lambda value: value
        shim = {'psycopg': driver, 'psycopg.rows': rows,
                'psycopg.types': types_package, 'psycopg.types.json': json_driver}
        with patch.dict(sys.modules, shim):
            sys.modules.pop('hub.service', None); sys.modules.pop('hub.db', None)
            service = importlib.import_module('hub.service')

        jobs = {}
        mutex = threading.Lock()
        advisory = {}
        both_counted = threading.Barrier(2)
        begin = threading.Barrier(2)

        class Result:
            def __init__(self, value): self.value = value
            def fetchone(self): return self.value

        class Transaction:
            def __init__(self): self.held = []; self.capacity_locked = False
            def __enter__(self): return self
            def __exit__(self, *_):
                for lock in reversed(self.held): lock.release()
            def execute(self, sql, parameters=()):
                if 'pg_advisory_xact_lock' in sql:
                    with mutex: lock = advisory.setdefault(parameters[0], threading.Lock())
                    lock.acquire(); self.held.append(lock)
                    self.capacity_locked = len(self.held) >= 2
                    return Result(None)
                if 'AND idem=' in sql:
                    return Result(None)
                if sql.startswith('WITH stale AS'):
                    return Result(None)
                if 'SELECT count(*)' in sql:
                    with mutex: number = 19 + len(jobs)
                    if not self.capacity_locked: both_counted.wait(timeout=3)
                    return Result({'n': number})
                if sql.startswith('INSERT INTO hub.jobs'):
                    mid, project, actor, idem, request_hash, goal, source, adapter = parameters
                    with mutex:
                        jobs[mid] = dict(id=mid, project=project, actor=actor, idem=idem,
                                         request_hash=request_hash, goal=goal, source_pin=source,
                                         adapter_pin=adapter, state='RESERVED', revision=1,
                                         plan=None, binding=None, cancel_requested=False,
                                         result=None, error=None)
                    return Result(None)
                if 'SELECT * FROM hub.jobs WHERE id=' in sql:
                    return Result(jobs[parameters[0]].copy())
                if sql.startswith('UPDATE hub.jobs SET plan='):
                    plan, binding, state, error, mid = parameters
                    jobs[mid].update(plan=plan, binding=binding, state=state, error=error, revision=2)
                    return Result(None)
                raise AssertionError(sql)

        class Executor:
            def create(self, mid, goal): return {'plan': {}, 'state': 'PLANNED', 'reason': None}

        hub = service.Hub.__new__(service.Hub); hub.executor = Executor()
        def submit(key):
            begin.wait(timeout=3)
            try:
                hub.create('lab', 'owner', key, {'goal': 'Review repository', 'profile': 'SYNTHETIC_LAB'})
                return 'admitted'
            except service.Denied as error:
                return str(error)

        with patch.object(service, 'connect', Transaction), patch.object(service, 'audit'), \
             patch.object(service, 'engine_pin', return_value='fixture-engine'), \
             patch.object(service, 'adapter_pin', return_value='fixture-adapter'):
            with ThreadPoolExecutor(max_workers=2) as pool:
                outcomes = list(pool.map(submit, ['distinct-one', 'distinct-two']))
        self.assertCountEqual(outcomes, ['admitted', 'pending_job_limit'])
        self.assertEqual(19+len(jobs), 20)


if __name__ == '__main__': unittest.main()
