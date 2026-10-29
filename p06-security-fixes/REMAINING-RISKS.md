# Remaining P0/P1 gates

| Priority | Status | Scope / next requirement |
|---|---|---|
| P0 acceptance | NOT_VERIFIED | Full Core eafd Git object/tree and complete 559-test regression are unavailable. Obtain the complete source/bundle, verify ancestry and apply/review only this scoped delta; rerun full tests/build before acceptance. The available 377 checks do not substitute for missing tests. |
| P0 activation | NOT_VERIFIED | Physical owner factor enrollment/isolation, trusted intent display and independent device verification are not demonstrated. Default enforcement of a public-key verifier is implemented; synthetic same-host keys do not prove real owner authorization. |
| P0 activation | NOT_VERIFIED | External witness atomic durability/generation retention and independent audit signer operations/rotation are not deployed or tested against real infrastructure. Unknown acknowledgement remains fail-closed. Joint rollback/privileged-host compromise is not solved by local triggers. |
| P0 identity premise | NOT_VERIFIED | Actual Sites authenticated-header/origin protection has not been probed; fixtures supply synthetic headers. Production ingress was not changed. |
| P1 known, outside these three findings | PARTIAL | `worker/write-failure.mjs:7` retains its older broad `constraint/UNIQUE` text classification. The previous review's synthetic ambiguous-message 409/503 defect is not silently included in this mission's three-finding fix; handle in a separate scoped correction. Existing explicit source-write outage tests pass, but they do not exhaust adapter error messages. |
| P1 data protection | PARTIAL | Secret scanning remains heuristic, with explicit bounded failure. Arbitrary unknown encodings/credentials and deletion of old external exports are not proven. Resource limits can reject an oversized safe history as 413; it is not mislabeled secret evidence. No live data was exported or rewritten. |
| P1 delivery / SDK | PARTIAL | PR #12 remains pinned to prior Core and must be independently repacked/reviewed later. Full Core source identity remains distinct from archive byte consistency. No SDK/LLM/OS sandbox or global ChatGPT enhancement is attested. |
| P1 SQL boundary | PARTIAL | Ordinary SQL-writer replacement protection is tested on native SQLite and Miniflare/D1, not a production-cloud migration. Privileged DDL/admin can remove triggers; host `state`, memory heads, epochs and approval-consumption transitions remain intentionally mutable. External effects already executed cannot be undone by revocation. |

NEW-1, NEW-3 and NEW-4 are FIXED within the available local source derivative and tested scope, pending independent review and complete-source acceptance. That does not imply a production P0 closure or remove SECURITY_HOLD.
