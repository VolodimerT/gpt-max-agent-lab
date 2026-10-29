"""A1-only interfaces. No capability or receipt accepted by the production Broker."""
from __future__ import annotations
import hashlib
import json
from dataclasses import asdict, dataclass
from typing import Any, Awaitable, Protocol

PROJECT = '1' * 32
SDK_COMMIT = '0dc4cf152bff1f50bdc0e41f28808563406545b2'
BASE_COMMIT = 'fe994e698fe508b99eb9cb24e144d5d4ff5bdafc'
TOOLS = ('repository_status', 'pull_requests', 'ci_status', 'commits', 'project_memory', 'read_file')
TERMINAL = {'COMPLETED', 'BLOCKED', 'FAILED', 'CANCELLED', 'INDETERMINATE'}


def canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False)


def digest(value: Any) -> str:
    return hashlib.sha256(canonical(value).encode()).hexdigest()


class Denied(ValueError):
    pass


@dataclass(frozen=True)
class Policy:
    project_id: str = PROJECT
    allowed_tools: tuple[str, ...] = TOOLS
    max_steps: int = 12
    max_turns: int = 24
    max_seconds: float = 30
    mode: str = 'local_readonly_fixture'

    def validate(self):
        if self.project_id != PROJECT or self.mode != 'local_readonly_fixture':
            raise Denied('fixture_scope_only')
        if not set(self.allowed_tools) <= set(TOOLS) or not self.allowed_tools:
            raise Denied('tool_scope')
        if (type(self.max_steps) is not int or not 1 <= self.max_steps <= 12 or
                type(self.max_turns) is not int or not 1 <= self.max_turns <= 24 or
                type(self.max_seconds) not in (float, int) or not 0 < self.max_seconds <= 30):
            raise Denied('budget')

    def data(self):
        return json.loads(canonical(asdict(self)))


@dataclass(frozen=True)
class ToolObservation:
    tool: str
    arguments: dict
    status: str
    data: Any
    source: dict

    def data_dict(self):
        return asdict(self)


class ToolAdapter(Protocol):
    """Adapters return data + source, never task status or authorization."""
    def invoke(self, tool: str, arguments: dict) -> ToolObservation | Awaitable[ToolObservation]: ...


class ApprovalGate(Protocol):
    def check(self, task: dict) -> dict: ...


class EvidenceSink(Protocol):
    def export(self, task: dict, operations: list[dict], events: list[dict]) -> dict: ...


@dataclass(frozen=True)
class CoreBinding:
    """Names match existing Core binding(c); transport/signature validation belongs to Core.

    A1 cannot issue this binding or use it to submit a result. A2 must validate
    the capability, owner/witness/audit receipts and exact source profile first.
    """
    capability_id: str
    project_id: str
    task_id: str
    execution_identity: str
    policy_hash: str
    core_revision: int
    scope_hash: str
    engine_hash: str
    handoff_hash: str
    handoff_revision: int


class TaskRegistryPort(Protocol):
    def read_status(self, project_id: str, task_id: str) -> dict: ...
    def commit_verified_result(self, binding: CoreBinding, evidence: dict, owner_receipt: dict) -> dict: ...


class DisabledExternalAdapter:
    """GitHub, Memory and Task Registry transport stays unimplemented/disabled in A1."""
    def invoke(self, *args, **kwargs):
        raise Denied('external_adapter_disabled_review_required')
    read_status = invoke
    commit_verified_result = invoke


class FixtureAdmission:
    """Trusted harness admission; NOT an owner approval or transferable capability."""
    def __init__(self, *, explicit: bool):
        self.explicit = explicit

    def check(self, task):
        if not self.explicit or task['policy']['project_id'] != PROJECT:
            raise Denied('approval_required')
        return {'format': 'gptmax.a1.fixture-admission.v1', 'task_id': task['id'],
                'plan_hash': digest(task['plan']), 'policy_hash': digest(task['policy']),
                'fixture_hash': task['fixture_hash'], 'source_hash': task['source_hash'],
                'real_owner_approval': False, 'production_authorized': False}
