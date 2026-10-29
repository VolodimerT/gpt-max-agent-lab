# A2 executed validation — 2026-10-29

Tested implementation bd2eef4ca7c4e736da8c14a549601e9a43133e57; exact base PR17 c085dea86ff38e70b813d7c4b39d2e9be981a02a.

102/102 normal tests, same102/102 optimized,16/16 actual SDK tests,zero skips.
118 distinct tests, not220. Original80 unit and16 SDK tests preserved;22 A2 tests added.
All15 validate.py commands meet expected exit codes; old8 demos retained,11 additional
A2 scenarios pass through validate_a2.py. Negative verifier exits are expected4.
Current command records/raw logs: evidence/a2/release/. A2 traces: evidence/a2/scenarios/.

Scenarios cover repository/multiple PRs/different HEAD/success and absent CI,
changed HEAD,incomplete pagination,403,429,injection,synthetic secret,syntax reproduction,
crash87/new process/calls16, cancellation and revocation after one call.
Transport-only tests cover all9 operations, blob integrity, receipt tamper, quota,
request budget, two-page success, wrong CI HEAD, invalid SHA/path, profile downgrade.

SDK uses exact A1.1 pinned source/lock with ScriptedModel, not LLM inference.
Provider calls zero. A2 scenarios use contract_fixture, not a live connection.
Current A2 status LIVE_NOT_CONNECTED; Broker SECURITY_HOLD, production unchanged.

Development failures/interrupted attempts are retained under development-logs/:
initial duplicated cwd wrote no source; first demo exported Store instead of Runtime;
DAG replay initially combined expansions and failed plan-version verification;
checkpoint/history duplication caused bounded payload failure, fixed by retaining
observations once in the journal and compact report receipts; projection initially
referenced a removed output field, fixed before final validation. Failing logs are
historical, not extra PASS counts. Earlier A1.1 evidence is baseline history.

Reproduce: README/A2-README.md. validate.py with prepared pinned SDK and
validate_a2.py are sequential offline lab validation, no Actions or paid provider.
No independent security acceptance, target tests, actual GitHub live analysis,
full Core regression, real owner/device approval or Android connection is claimed.
