# Capability matrix

Statuses describe this A1 package, not historical SDK jobs or security PR acceptance.

| Capability | Implementation | Validation / connection |
|---|---|---|
| Russian/English bounded repository-analysis planner and DAG | IMPLEMENTED | TESTED |
| Runtime, all requested states, operation permissions and budgets | IMPLEMENTED | TESTED |
| Adaptive CI-to-status replan and explicit information gaps | IMPLEMENTED | TESTED |
| SQLite journal, checkpoints, source/task versions, exclusive executor | IMPLEMENTED | TESTED |
| Real crash/new-process recovery; completed effects not repeated | IMPLEMENTED | TESTED |
| Unknown effects, no automatic write retry, manual receipt acceptance | IMPLEMENTED | TESTED |
| Independent deterministic verifier and portable evidence exports | IMPLEMENTED | TESTED |
| Tamper, transcript rehash and database rollback rejection | IMPLEMENTED | TESTED |
| Scoped file reader, secret redaction, local evidence writer | IMPLEMENTED | TESTED |
| Fixture GitHub and memory readers; local task registry | IMPLEMENTED | TESTED |
| Fixed-endpoint read-only GitHub adapter | IMPLEMENTED | TESTED transport contracts; NOT_CONNECTED live |
| Official SDK ScriptedModel prepared-runtime seam | IMPLEMENTED | BLOCKED local SDK absent; SDK_NOT_RUN; seam untested |
| Existing protected SDK Broker | BLOCKED | SECURITY_HOLD preserved; fixture history is not A1 execution |
| Core context and task adapters | NOT_CONNECTED | Exact follow-up mapping in CORE-INTEGRATION.md |
| External writes, arbitrary shell/network, account operations | BLOCKED | No registry entries; permission denial tested |
| Paid provider inference, Actions dispatch, production autonomy | BLOCKED | No calls or activation in A1 |
| Independent security acceptance / production readiness | BLOCKED | Not claimed |

`VERIFIED` is scoped to local observed execution and derived evidence. Fixtures and fallback statuses retain explicit unverified information. SDK calls for this mission: **0**. Provider calls: **0**. New Actions jobs dispatched: **0**. Deployment/merge: **0**.
