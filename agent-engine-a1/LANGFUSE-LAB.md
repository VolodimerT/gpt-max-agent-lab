# Langfuse observability candidate — A2 Lab only

**Status:** code prepared on a separate Lab branch; no real account connected; no production change. Never merge/deploy without owner review.

## Mandatory secret rotation
A Langfuse secret key was pasted into a conversation. **Revoke the exposed key** in Langfuse project Settings > API Keys and create fresh keys. Do not put either key in this repository, chats, test logs, workflow files, or command-line arguments. Configure fresh keys solely via an approved secret manager in an isolated test environment.

## Safety model
- Disabled unless both `GPTMAX_LANGFUSE_ENABLED=true` and `GPTMAX_LANGFUSE_METADATA_ONLY_ACK=true` are set.
- Uses Langfuse Python SDK v5 with `should_export_span` filtering **only** four `gptmax.lab.*` event names. The default SDK configuration may transmit model prompts and completions; do not replace this client with an unfiltered `get_client()`.
- Strict enums and bounded integers only; no prompts, responses, traces of source code, memory, paths, user/account IDs, free-form errors or metadata.
- Langfuse SDK/OTel may add its own resource/transport attributes: inspect actual outgoing payloads and the remote dashboard before broader use. The adapter does not control other exporters in the process.
- SDK failure never changes the task control flow. `record() == True` is a local submission, not confirmed receipt.
- No canonical Runtime hooks are wired yet. Python Agents SDK's own tracing stays untouched and must not be auto-exported.

## Offline verification (no credentials, network, or external services)
From `agent-engine-a1`:
```sh
python3 -B -m unittest discover -s tests -p 'test_langfuse_metadata.py' -v
python3 -B -m unittest discover -s tests -v
```
Run all A2 original regression commands after checkout in a clean environment. Tests use synthetic keys and fake client objects.

## First real synthetic trace (later, after review and rotation)
Install `langfuse` Python SDK v5 into a **separate pinned Lab profile**, not the sealed A1.1 SDK environment.
Through a secret manager, set `LANGFUSE_SECRET_KEY`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_BASE_URL=https://cloud.langfuse.com` (EU). Set both opt-in flags only for the smoke test, then run the following in an isolated process:
```python
from a1.langfuse_metadata import create_observer
obs = create_observer()
assert obs.record("task_started", state="started", duration_ms=0, step_count=0)
obs.flush()
```
Inspect Langfuse **Tracing** for `gptmax.lab.task_started`. Verify only synthetic allowed metadata appears. Remove the opt-in flags immediately after the test. No real task content should be sent.

## Release gates
1. Rotate the compromised secret; review and verify the credential storage and outbound network restrictions.
2. Run all A2 tests and a fresh SDK compatibility/OTel leak test with actual installed version. This change contains no lockfile or CI workflow edits.
3. Verify exact project/source revision and only then decide whether to add a canonical Runtime event hook in a separate approved change.
4. Recover/accept complete GPT MAX Core and clear SECURITY_HOLD before considering protected Broker or production.
5. Never change private Site31/Android, Render/SEFIROT, billing, or production secrets under this PR.

Official documentation: https://langfuse.com/docs/observability/sdk/overview
