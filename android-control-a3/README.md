Current C5 working LAB profile and commands: ../c5-integration/README.md. Earlier component text/evidence below is baseline history; protected execution still default-off.

Current unified candidate: ../a4-integration/README.md and its test matrix. The component description/evidence below is retained as baseline history; current counts and source authority are A4.

# A3 Android Agent Control — isolated route candidate

Extends existing GPT MAX /agent and /max as a LAB overlay, reusing the exact existing ui-save.mjs shell from sdk-broker-smoke/runtime/worker. No Core files, production routes, A1.1/A2 engine or Broker are rewritten. panel.mjs exports agentControlPanel for future existing-router mounting. The Python loopback host is only an isolated acceptance harness for these two paths, not a new deployed application.

Base A2 PR18:59e84cef19cc805be588cf67873ffb00ad90f55f. A2 is offline-tested, LIVE_NOT_CONNECTED; W2/full Core recovery is not assumed complete. Run remains hardcoded default-off: no client flag, approval or environment variable can activate executor. LAB confirmation is not an independent owner grant.

## Run locally

Requires Python3.12+ and Node18+ (existing HTML shell renderer), no install/billing/API key.

```sh
python3 -B android-control-a3/server.py --database /tmp/gptmax-a3-lab.sqlite --port 8765
```

Open http://127.0.0.1:8765/agent or /max on the host browser. SQLite lives at your chosen path outside source; restart with the same path restores missions/audit. This local durability is not hosted permanent storage: preserve that file on a durable user-owned disk. Back up while server is stopped or via SQLite backup API; no user database ships in this package.

1. Enter a bounded repository-review goal. The existing A2 Planner produces the initial DAG. Dynamic later stages are not invented before observations exist.
2. Inspect exact goal, revision/HEAD, steps and planned operations. No real permissions have been issued.
3. Explicitly check the LAB confirmation checkbox and confirm. This binds mission/plan/revision/HEAD and creates a short-lived LAB nonce only.
4. Run returns BLOCKED / NOT_CONNECTED / SECURITY_HOLD, never COMPLETED. Budgets/cost remain zero. Status refreshes server state. Cancel revokes the local confirmation.
5. Refresh/reopen /agent or /max: localStorage stores only mission ID; server reloads the actual mission. Connection failure preserves the prior view with an explicit stale warning.

## Tested

19 control service tests pass. Original A2 engine regression102/102 passes with all engine sources unchanged. Chromium mobile viewport390x844 passes11 browser checks: plan, explicit confirmation, default-off/double Run, refresh, offline warning/no false completion, reconnect, /max restoration, cancel, width containment and close/reopen view. Screenshots: evidence/mobile-plan.png, mobile-blocked.png, mobile-offline.png. These are real browser captures, not generated mockups. Physical Android acceptance has NOT been performed. Additional real HTTP checks pass: CSRF403, foreign project403, stale HEAD409, bad approval403 and HTML-in-goal rendered as text only.

```sh
python3 -B -m unittest discover -s android-control-a3 -v
# Optional prepared Playwright + Chromium environment, no paid browser service:
A3_BASE=http://127.0.0.1:8765 node android-control-a3/browser-test.cjs
```

Browser test uses installed playwright and /usr/bin/chromium; it does not download/install them. HTML uses the existing shell; all untrusted mission text is inserted via textContent. No arbitrary source HTML is rendered. Plan sections collapse for long mobile viewing; controls are >=48px and grouped near the bottom.

## Android acceptance

Run the same source on a trusted workstation. If USB debugging is already authorized, a user may use `adb reverse tcp:8765 tcp:8765` and open http://127.0.0.1:8765/agent in Android Chrome. Do not expose this LAB host on 0.0.0.0 or a public tunnel. Verify input/plan/explicit LAB approval, expired approval after60 seconds, double Run, refresh, airplane-mode connection warning, reconnect, close/reopen, /max and Cancel. Capture device/browser version and evidence; success means LAB control works and Run stays BLOCKED, not real execution.

This is a browser dashboard, not an installed ChatGPT Android plugin. Remote Codex loopback is not directly reachable from your phone. Real hosting, HTTPS and authenticated owner integration require a separate reviewed connection, not a paid deployment in this mission.

## Security boundaries / remaining activation gates

Single synthetic actor lab-owner/project lab-project only. Loopback session/Host/Origin/CSRF guards support lab tests; opening the UI creates a LAB session and is NOT proof of real owner identity. Production must reuse existing authenticated Core actor/project ACL, secure HTTPS session, independent owner approval, revocation and audit; never expose this singleton lab session publicly.

LAB approval checks exact revision/HEAD/plan hash, nonce and expiry. Cancellation clears it. Mutating calls use durable idempotency with payload conflict checks; Run's repeated UI key is stable per mission/revision. No agent grants real authority. A changed server mission revision or supplied HEAD returns409; HEAD is the pinned A2 implementation, not a claim of live GitHub freshness. Future live source/task pins must be authoritatively revalidated.

Audit/mission SQLite is local lab state, not a signed independent audit root or protection against a database administrator. No real execution/results are fabricated: results/evidence remain absent, UNVERIFIED/BLOCKED explicit. API-CONTRACT.md defines implemented lab methods and future mounting requirements. No migration/deploy/merge/Actions/paid APIs, real grants, Broker activation or production1.0.0/revision14 changes.
