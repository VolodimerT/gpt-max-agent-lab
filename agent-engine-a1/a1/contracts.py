"""Strict, versioned A1 contracts. No Core mutation or SDK dependency."""
from __future__ import annotations
import hashlib
import json
import re
from dataclasses import asdict, dataclass, field
from enum import StrEnum
from typing import Any

FORMAT = 'gptmax.a1.v1'
REPO = 'VolodimerT/gpt-max-agent-lab'
BASE = 'e4996fe756331cb389fbddcbadea31237c644557'
SDK_COMMIT = '0dc4cf152bff1f50bdc0e41f28808563406545b2'

class State(StrEnum):
    CREATED='CREATED'
    PLANNED='PLANNED'
    RUNNING='RUNNING'
    WAITING_APPROVAL='WAITING_APPROVAL'
    VERIFYING='VERIFYING'
    COMPLETED='COMPLETED'
    BLOCKED='BLOCKED'
    FAILED='FAILED'
    CANCELLED='CANCELLED'
    INDETERMINATE='INDETERMINATE'

class Denied(ValueError): pass
class SourceError(RuntimeError): pass
class IntegrityError(ValueError): pass


def canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False)


def digest(value: Any) -> str:
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

SECRET = re.compile(r'(?:sk-(?:proj-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{12,}|github_pat_[A-Za-z0-9_]+|Bearer\s+[^\s"\\]+|-----BEGIN [A-Z ]*PRIVATE KEY-----)', re.I)
SENSITIVE = re.compile(r'^(?:authorization|cookie|password|secret|access_token|refresh_token|api_key|private_key)$', re.I)


def clean(value: Any, depth: int = 0) -> Any:
    if depth > 16: raise Denied('data_depth_limit')
    if isinstance(value, dict):
        return {str(k): '[REDACTED]' if SENSITIVE.match(str(k)) else clean(v, depth+1) for k,v in value.items()}
    if isinstance(value, list): return [clean(x, depth+1) for x in value]
    if isinstance(value, str):
        value = SECRET.sub('[REDACTED]', value)
        return re.sub(r'(https?://[^\s?"<>]+)\?[^\s"<>]*', r'\1', value)
    if value is None or type(value) in (int, float, bool): return value
    raise Denied('non_json_data')


def safe(value: Any) -> Any:
    result=clean(value)
    if len(canonical(result).encode()) > 131072: raise Denied('payload_limit')
    return result


def exact(value: dict, fields: set[str]) -> None:
    if type(value) is not dict or set(value) != fields: raise Denied('contract_fields')

@dataclass(frozen=True)
class Limits:
    calls: int = 30
    seconds: float = 120.0
    context_bytes: int = 65536
    cost_microusd: int = 0

    def validate(self):
        if type(self.calls) is not int or not 0 <= self.calls <= 30: raise Denied('call_limit')
        if type(self.seconds) not in (int,float) or not 0 <= self.seconds <= 120: raise Denied('time_limit')
        if type(self.context_bytes) is not int or not 0 <= self.context_bytes <= 65536: raise Denied('context_limit')
        if type(self.cost_microusd) is not int or self.cost_microusd != 0: raise Denied('provider_cost_forbidden')

@dataclass
class Step:
    id: str
    operation: str
    inputs: dict
    depends_on: list[str]
    evidence: str
    mandatory: bool = True
    status: str = 'pending'
    attempt: int = 0
    call_id: str | None = None
    observation: dict | None = None

@dataclass
class Plan:
    version: int
    scope_hash: str
    steps: list[Step]
    required: list[str]
    format: str = FORMAT
    reason: str = 'initial_goal'

    def data(self): return asdict(self)

    def validate(self, registry: dict):
        if self.format != FORMAT or type(self.version) is not int or self.version < 1: raise Denied('plan_version')
        ids=[s.id for s in self.steps]
        if len(ids)!=len(set(ids)) or not ids or len(ids)>40: raise Denied('plan_ids')
        visited=set()
        for s in self.steps:
            if s.operation not in registry: raise Denied('operation_not_registered')
            if not set(s.depends_on) <= set(ids) or s.id in s.depends_on: raise Denied('dependency')
        while len(visited)<len(ids):
            ready=[s.id for s in self.steps if s.id not in visited and set(s.depends_on)<=visited]
            if not ready: raise Denied('dependency_cycle')
            visited.update(ready)
        if not set(self.required)<=set(ids): raise Denied('required_steps')


def plan_from(data: dict) -> Plan:
    return Plan(**{**data,'steps':[Step(**s) for s in data['steps']]})
