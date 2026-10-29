# A1.1 capability matrix

| Function | Status | Evidence / boundary |
|---|---|---|
| One Planner, DAG, adaptive plan versions | IMPLEMENTED / TESTED | Source-error scenario; no PR14 planner imported |
| One Runtime, lifecycle/scopes/budgets/cancel/revoke | IMPLEMENTED / TESTED | 80 unit tests include unchanged original57 |
| Durable journal/checkpoints/crash recovery | IMPLEMENTED / TESTED | Real crash/new process; no completed-effect replay |
| Unknown outcomes/manual receipt reconciliation | IMPLEMENTED / TESTED | Never automatic write retry |
| One Verifier; checkpoint vs result | IMPLEMENTED / TESTED | Incomplete tasks fail result acceptance |
| Goal/plan/policy/source/receipt binding | IMPLEMENTED / TESTED | External initial seal/advancing anchor/per-run nonce |
| Common bounded credential handling | IMPLEMENTED / TESTED | Synthetic format/encoding/exception tests; heuristic limits |
| Mandatory provenance/no fixture fallback | IMPLEMENTED / TESTED | Source metadata, MIXED and UNVERIFIED preserved |
| Actual official SDK Runner/ScriptedModel/function_tool | IMPLEMENTED / TESTED | 16 SDK tests; per-task SDK_RUN; synthetic only |
| Local file/fixture memory/task adapters | IMPLEMENTED / TESTED | Project/repository scope and safe exports |
| Read-only GitHub transport adapter | IMPLEMENTED / TESTED offline; NOT_CONNECTED live | Fixed endpoints/transport tests |
| LLM/provider/general autonomous reasoning | BLOCKED / NOT_IMPLEMENTED | No paid calls; bounded scripted decisions |
| Core P0.7 / private memory / task transitions | BLOCKED / NOT_CONNECTED | Full accepted Core unavailable; next contract documented |
| Protected Broker / real grants | BLOCKED / SECURITY_HOLD | Synthetic hash capability is not general authority |
| Android ChatGPT plugin / production | BLOCKED / NOT_CONNECTED by A1.1 | No deployment/plugin installation claimed |
| OS isolation / independent owner-device proof | NOT_VERIFIED | Python guard/synthetic anchors are not these proofs |
| Independent security acceptance | NOT_VERIFIED | Test counts are not security approval |

RESULT_VERIFIED means complete scoped laboratory execution/report integrity; live_truth stays UNVERIFIED. Real SDK ScriptedModel calls are not LLM inference. Zero provider calls, production changes, Actions dispatches, merges and real owner confirmations.
