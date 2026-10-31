"""Lab-only Langfuse metadata adapter; NOT connected to GPT MAX production.

Do not send prompts, responses, memory, source text, user IDs, paths,
credentials, raw errors or arbitrary metadata.
"""
from __future__ import annotations
import os
from typing import Any, Callable, Mapping

EVENTS = frozenset({"task_started", "step_completed", "task_blocked", "task_finished"})
STATES = frozenset({"started", "success", "blocked", "failed", "cancelled"})
ERRORS = frozenset({"NONE", "POLICY_BLOCK", "BUDGET_EXCEEDED",
                    "INVALID_RECEIPT", "TIMEOUT", "UNKNOWN"})
SAFE_NAMES = frozenset("gptmax.lab." + event for event in EVENTS)
EU_HOST = "https://cloud.langfuse.com"


def only_safe_spans(span: Any) -> bool:
    """Block SDK's default GenAI/OpenAI/Agents prompt-export spans."""
    return type(getattr(span, "name", None)) is str and span.name in SAFE_NAMES


class DisabledObserver:
    enabled = False

    def record(self, event: str, *, state: str, duration_ms: int = 0,
               step_count: int = 0, error_code: str = "NONE") -> bool:
        return False

    def flush(self) -> bool:
        return False


class EnabledObserver:
    enabled = True

    def __init__(self, client: Any):
        self._client = client

    def record(self, event: str, *, state: str, duration_ms: int = 0,
               step_count: int = 0, error_code: str = "NONE") -> bool:
        if type(event) is not str or event not in EVENTS:
            raise ValueError("unapproved_event")
        if type(state) is not str or state not in STATES:
            raise ValueError("unapproved_state")
        if type(error_code) is not str or error_code not in ERRORS:
            raise ValueError("unapproved_error_code")
        if type(duration_ms) is not int or not 0 <= duration_ms <= 86400000:
            raise ValueError("invalid_duration_ms")
        if type(step_count) is not int or not 0 <= step_count <= 1000:
            raise ValueError("invalid_step_count")
        metadata = {"status": state, "duration_ms": duration_ms,
                    "step_count": step_count, "error_code": error_code}
        try:
            with self._client.start_as_current_observation(
                as_type="span", name="gptmax.lab." + event, metadata=metadata
            ):
                pass
        except Exception:
            return False
        return True  # local SDK result, NOT proof of cloud delivery

    def flush(self) -> bool:
        try:
            self._client.flush()
        except Exception:
            return False
        return True  # NOT proof of remote receipt


def create_observer(env: Mapping[str, str] | None = None,
                    *, client_factory: Callable[..., Any] | None = None
                    ) -> DisabledObserver | EnabledObserver:
    cfg = os.environ if env is None else env
    if cfg.get("GPTMAX_LANGFUSE_ENABLED") != "true":
        return DisabledObserver()
    if cfg.get("GPTMAX_LANGFUSE_METADATA_ONLY_ACK") != "true":
        raise RuntimeError("export_not_approved")
    if cfg.get("LANGFUSE_BASE_URL") != EU_HOST:
        raise RuntimeError("unapproved_region")
    if not cfg.get("LANGFUSE_PUBLIC_KEY") or not cfg.get("LANGFUSE_SECRET_KEY"):
        raise RuntimeError("credentials_not_configured")
    # Bind the values actually reviewed above. Relying on the SDK's ambient
    # environment would silently ignore an explicitly supplied configuration.
    try:
        if client_factory is None:
            from langfuse import Langfuse  # optional import; none while disabled
            client_factory = Langfuse
        client = client_factory(
            public_key=cfg["LANGFUSE_PUBLIC_KEY"],
            secret_key=cfg["LANGFUSE_SECRET_KEY"],
            base_url=EU_HOST,
            should_export_span=only_safe_spans,
        )
    except Exception:
        # SDK constructor/import errors may include URLs, credentials or paths.
        raise RuntimeError("observer_initialization_failed") from None
    return EnabledObserver(client)

