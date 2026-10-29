"""Completion authority is deterministic evidence verification, never assistant prose."""
import re
from .contracts import Denied, canonical, digest
from .planner import next_action


def check_observation(adapter, tool, arguments, observation):
    expected = adapter.observation(tool, arguments)
    if canonical(observation) != canonical(expected):
        raise Denied('evidence_source_or_result')
    if observation['status'] != 'ok':
        return 'UNVERIFIED'
    data = observation['data']
    valid = False
    if tool == 'repository_status':
        valid = isinstance(data, dict) and isinstance(data.get('has_prs'), bool) and isinstance(data.get('head'), str) and re.fullmatch('[a-f0-9]{40}', data['head']) is not None
    elif tool == 'pull_requests':
        valid = isinstance(data, dict) and isinstance(data.get('items'), list) and all(
            isinstance(p.get('head'), str) and re.fullmatch('[a-f0-9]{40}', p['head']) is not None and isinstance(p.get('number'), int) for p in data['items'])
    elif tool == 'ci_status':
        valid = isinstance(data, dict) and data.get('commit_sha') == arguments['commit_sha'] and data.get('conclusion') in {'success', 'failure', 'pending'}
    elif tool == 'commits':
        valid = isinstance(data, dict) and data.get('sha') == arguments['commit_sha'] and isinstance(data.get('message'), str)
    else:
        valid = isinstance(data, str) and 0 < len(data) <= 10_000
    if not valid:
        raise Denied('evidence_schema')
    return 'VERIFIED'


def verified_observations(operations):
    return {op['arguments']['step_id']: op['observation'] for op in operations if op['state'] == 'RECEIVED'}


def verify_operations(adapter, operations):
    seen = set()
    for op in operations:
        if op['id'] in seen:
            raise Denied('duplicate_operation')
        seen.add(op['id'])
        if op['state'] != 'RECEIVED':
            raise Denied('unknown_outcome')
        expected = digest({k: op[k] for k in ('id', 'task_id', 'call_id', 'state', 'tool', 'arguments', 'started_at', 'finished_at', 'observation', 'verification')})
        if op['evidence_hash'] != expected or check_observation(adapter, op['tool'], op['arguments'], op['observation']) != op['verification']:
            raise Denied('evidence_hash_or_verification')


def report(plan, operations):
    obs = verified_observations(operations)
    complete = 'repo' in obs and obs['repo']['status'] == 'ok' and next_action(plan, obs) is None
    gaps = [s for s, o in obs.items() if o['status'] != 'ok']
    # Missing PR listing is a gap even if the model wants to finish.
    if (obs.get('repo', {}).get('data') or {}).get('has_prs') and not (obs.get('prs', {}).get('data') or {}).get('items'):
        gaps.append('prs')
    findings = [{'step_id': op['arguments']['step_id'], 'tool': op['tool'],
                 'operation_id': op['id'], 'source': op['observation']['source']['uri'],
                 'evidence_hash': op['evidence_hash'], 'verification': op['verification'],
                 'data': op['observation']['data']} for op in operations if op['state'] == 'RECEIVED']
    ci = obs.get('ci', {})
    conclusions = []
    if ci.get('status') == 'ok':
        conclusions.append({'claim': 'CI reports ' + ci['data']['conclusion'] + ' for the discovered PR head.',
                            'supported_by': ['ci', 'prs']})
    elif 'ci' in obs:
        conclusions.append({'claim': 'CI is unavailable. Project CI readiness remains unverified; commit and memory data do not establish it.',
                            'supported_by': ['ci']})
    if obs.get('repo', {}).get('status') == 'ok' and not obs['repo']['data']['has_prs']:
        conclusions.append({'claim': 'No open PRs are reported; review uses the repository head commit and scoped documentation.',
                            'supported_by': ['repo', 'commits', 'file']})
    return {'format': 'gptmax.a1.report.v1', 'goal': plan['goal'],
            'status': 'COMPLETED' if complete and not gaps else 'BLOCKED',
            'verification': 'VERIFIED' if complete and not gaps else 'UNVERIFIED',
            'gaps': sorted(set(gaps)), 'findings': findings, 'conclusions': conclusions,
            'sdk_runtime_executed': True, 'real_llm_executed': False,
            'production_integration': False, 'provider_calls': 0}
