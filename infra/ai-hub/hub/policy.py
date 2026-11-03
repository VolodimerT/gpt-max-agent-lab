"""Host admission and provider contracts; no paid or protected dispatch implementation."""
import hashlib
import hmac
import json
import re
from pathlib import Path
from a1.contracts import Denied, ensure_safe, engine_pin, digest

PROVIDERS = {
    'openai': {'protocol': 'responses', 'origin': 'https://api.openai.com'},
    'anthropic': {'protocol': 'messages', 'origin': 'https://api.anthropic.com'},
}

def adapter_pin():
    root=Path(__file__).resolve().parent
    return digest({p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(root.glob('*.py'))})

def provider_call(provider, *, cost_microusd=0, budget_microusd=0):
    if provider not in PROVIDERS: raise Denied('provider_not_allowlisted')
    if type(cost_microusd) is not int or type(budget_microusd) is not int or cost_microusd < 0 or budget_microusd < 0:
        raise Denied('invalid_budget')
    if cost_microusd > budget_microusd: raise Denied('budget_exceeded')
    # Deliberately no HTTP/provider SDK call or flag that could enable one.
    raise Denied('provider_not_connected_security_hold')

def authenticate(header, auth_file, project):
    # Host reads on every request: replacing this private file revokes access.
    data=json.loads(Path(auth_file).read_text())
    if not isinstance(header,str) or not header.startswith('Bearer '): raise Denied('unauthorized')
    presented=hashlib.sha256(header[7:].encode()).hexdigest()
    for entry in data['principals']:
        if hmac.compare_digest(entry['token_sha256'],presented):
            if project not in entry['projects']: raise Denied('project_forbidden')
            return entry['actor']
    raise Denied('unauthorized')

def principal_enabled(auth_file, actor, project):
    entries=json.loads(Path(auth_file).read_text())['principals']
    return any(entry['actor']==actor and project in entry['projects'] for entry in entries)

def bounded_id(value):
    if not isinstance(value,str) or not re.fullmatch('[a-zA-Z0-9_-]{1,64}',value): raise Denied('invalid_identifier')
    ensure_safe(value)
    return value

def admit_goal(data):
    if type(data) is not dict or set(data) != {'goal','profile'}: raise Denied('contract_fields')
    if data['profile'] != 'SYNTHETIC_LAB': raise Denied('security_hold')
    if not isinstance(data['goal'],str) or not 1 <= len(data['goal']) <= 2048: raise Denied('goal_limit')
    ensure_safe(data)
    return data['goal']

def binding(job):
    return digest({'id':job['id'],'actor':job['actor'],'project':job['project'],
                   'source_pin':job['source_pin'],'adapter_pin':job['adapter_pin'],'plan':job['plan'],'goal_hash':digest(job['goal']),
                   'profile':'SYNTHETIC_LAB','cost_microusd':0})

def fresh(job):
    if job['source_pin'] != engine_pin(): raise Denied('engine_source_drift')
    if job['adapter_pin'] != adapter_pin(): raise Denied('adapter_source_drift')
    if job['binding'] != binding(job): raise Denied('plan_binding_changed')
