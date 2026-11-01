# Implemented / verified / blocked

VERIFIED below means observed local regression, not independent security acceptance.

| Requirement | Status | Evidence |
|---|---|---|
| W3 wrapped credentials + correct bounds | IMPLEMENTED / VERIFIED | baseline-w3 vs targeted/final Engine logs; synthetic prefix/encoding/JSON/goal/SQLite/export probes |
| Compare correct/wrong/missing HEAD and base | IMPLEMENTED / VERIFIED | test_a4_w3, original transport tests; malformed evidence never gets a receipt |
| Goal → Plan → tool selection | IMPLEMENTED / VERIFIED | Engine suites and A3 canonical-plan test |
| Observation → adaptive DAG/replan | IMPLEMENTED / VERIFIED | original A1 source-error demo; A2 journal-order expansion |
| Tools → receipts → report → Verifier | IMPLEMENTED / VERIFIED | final traces and portable verification commands |
| Android plan/status + Run hold | IMPLEMENTED / VERIFIED | mobile-browser.log, android-service.log |
| Cancel durable; stale Run replay | IMPLEMENTED / VERIFIED | baseline-replay.log, fixed test and restart test |
| PR HEAD/revision/403/429/pages | IMPLEMENTED / VERIFIED | A2 scenarios and HTTP409/403 |
| Crash → new process; unknown-write no-retry | IMPLEMENTED / VERIFIED | retained Engine recovery tests and A2 actual crash87 |
| ACL/CSRF/approval nonce/expiry/revoke | IMPLEMENTED / VERIFIED in LAB |22 Control tests, HTTP5 checks; no real owner claim |
| Tampered checkpoint/provenance | IMPLEMENTED / VERIFIED | original integrity/profile/source tests, retained traces |
| Source drift rejection | IMPLEMENTED / VERIFIED | Control test_engine_drift_invalidates_confirmation |
| Official SDK | VERIFIED SDK_RUN |16 pinned SDK tests; provider_calls0 |
| Real live GitHub | BLOCKED / LIVE_NOT_CONNECTED | no owner-approved host GET port connected |
| Protected Core/Broker authority | BLOCKED / SECURITY_HOLD | synthetic hash scope not widened; W2 completion not assumed |
| Physical Android/ChatGPT plugin | NOT_TESTED / NOT_CONNECTED | mobile browser captures only |

No tests were removed/disabled. A3 test_control.py retains its original19 tests and adds3; Engine preserves original102 and adds11. SDK original16 unchanged. Earlier failing/interrupted runs remain as historical evidence, not additional PASS counts. Current screenshots were copied into A4 evidence; baseline A3 screenshots remain unchanged.
