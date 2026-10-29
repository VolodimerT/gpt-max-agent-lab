"""Bounded bilingual intent parser + versioned, validated plan. No unrestricted reasoning."""
import re
from .contracts import Denied, Policy, digest

DEFINITIONS = {
    'repo': ('repository_status', [], 'always', 'repository identity and head'),
    'prs': ('pull_requests', ['repo'], 'has_prs', 'PR head commits and status'),
    'ci': ('ci_status', ['prs'], 'has_prs', 'CI status for discovered PR head'),
    'commits': ('commits', ['repo'], 'no_prs_or_ci_unavailable', 'commit metadata for discovered head'),
    'memory': ('project_memory', ['repo'], 'ci_unavailable', 'recorded context; never substitutes for CI'),
    'file': ('read_file', ['repo'], 'documentation_or_no_prs', 'scoped README content'),
}


def plan_goal(goal: str, policy: Policy) -> dict:
    policy.validate()
    if not isinstance(goal, str) or not 1 <= len(goal) <= 2000:
        raise Denied('goal_bound')
    lower = goal.lower()
    if not re.search(r'project|repository|repo\b|проект|репозитор', lower):
        raise Denied('unsupported_goal_need_project_analysis')
    # This classifier defines supported A1 intent; no apparent arbitrary task execution.
    if not re.search(r'check|review|analy[sz]|inspect|провер|анализ|оцен', lower):
        raise Denied('unsupported_goal_need_analysis_verb')
    plan = {'format': 'gptmax.a1.plan.v1', 'version': 1, 'goal': goal,
            'intent': 'project_review', 'documentation': bool(re.search(r'readme|docs|documentation|документ', lower)),
            'policy_hash': digest(policy.data()), 'steps': []}
    for step_id, (tool, deps, when, proof) in DEFINITIONS.items():
        if tool not in policy.allowed_tools:
            # Do not silently create an incomplete plan.
            raise Denied('required_tool_not_allowed:' + tool)
        plan['steps'].append({'step_id': step_id, 'goal': proof, 'inputs': {
            'project_id': policy.project_id, 'bindings': {'repo': 'fixture repository',
            'prs': 'repo.has_prs', 'ci': 'prs.items[0].head', 'commits': 'repo.head',
            'memory': 'review_context', 'file': 'README.md'}[step_id]},
            'dependencies': deps, 'allowed_tools': [tool], 'when': when,
            'expected_evidence': {'predicate': 'fixture_exact_and_schema', 'source_required': True},
            'limits': {'max_operations': 1, 'unknown_outcome': 'stop_no_retry'},
            'stop_conditions': ['cancelled', 'deadline', 'scope_denied', 'indeterminate']})
    validate_plan(plan, policy)
    return plan


def validate_plan(plan: dict, policy: Policy):
    policy.validate()
    if (set(plan) != {'format', 'version', 'goal', 'intent', 'documentation', 'policy_hash', 'steps'} or
            type(plan.get('version')) is not int or plan['version'] != 1):
        raise Denied('plan_shape')
    if plan.get('format') != 'gptmax.a1.plan.v1' or plan.get('policy_hash') != digest(policy.data()):
        raise Denied('plan_policy_binding')
    if plan.get('intent') != 'project_review' or type(plan.get('documentation')) is not bool:
        raise Denied('plan_intent')
    steps = plan.get('steps', [])
    if len(steps) != len(DEFINITIONS) or len({s['step_id'] for s in steps}) != len(steps):
        raise Denied('plan_steps')
    seen = set()
    for s in steps:
        if set(s) != {'step_id', 'goal', 'inputs', 'dependencies', 'allowed_tools', 'when', 'expected_evidence', 'limits', 'stop_conditions'}:
            raise Denied('step_shape')
        sid = s['step_id']
        if sid not in DEFINITIONS:
            raise Denied('unknown_step')
        tool, deps, when, proof = DEFINITIONS[sid]
        if (s['goal'] != proof or s['dependencies'] != deps or not set(deps) <= seen or
                s['allowed_tools'] != [tool] or tool not in policy.allowed_tools or s['when'] != when or
                s['inputs']['project_id'] != policy.project_id or
                s['limits'] != {'max_operations': 1, 'unknown_outcome': 'stop_no_retry'} or
                s['expected_evidence'] != {'predicate': 'fixture_exact_and_schema', 'source_required': True}):
            raise Denied('plan_structure_or_scope')
        seen.add(sid)


def next_action(plan: dict, observations: dict) -> tuple[str, dict] | None:
    """Same data-dependent selector used by the model responder and enforcement boundary."""
    def call(sid, **args):
        return DEFINITIONS[sid][0], {'step_id': sid, **args}
    repo = observations.get('repo')
    if repo is None:
        return call('repo')
    if repo['status'] != 'ok':
        return None
    has_prs = repo['data']['has_prs']
    prs = observations.get('prs')
    ci = observations.get('ci')
    if has_prs:
        if prs is None:
            return call('prs')
        if prs['status'] != 'ok' or not prs['data']['items']:
            return None
        if ci is None:
            return call('ci', commit_sha=prs['data']['items'][0]['head'])
    missing_ci = has_prs and ci is not None and ci['status'] != 'ok'
    if (not has_prs or missing_ci) and 'commits' not in observations:
        return call('commits', commit_sha=repo['data']['head'])
    if missing_ci and 'memory' not in observations:
        return call('memory', key='review_context')
    if (plan['documentation'] or not has_prs) and 'file' not in observations:
        return call('file', path='README.md')
    return None
