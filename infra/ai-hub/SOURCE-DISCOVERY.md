# H1 source discovery — 2026-11-03

Remote branch advertisements and live PR metadata were reread, not inferred from the requested historical checkpoint. See `evidence/remote-heads.txt`, `pr-discovery.json`, `core-candidate-files.txt` and fetch log.

| Source | Confirmed SHA | Authority |
|---|---|---|
| PR22/current C5 base | `186b3052a9bbf2050d907edbf46338507a69c9e7` | H1 branch base, existing unified LAB candidate |
| A1.1 PR17 | `c085dea86ff38e70b813d7c4b39d2e9be981a02a` | ancestor of H1 base |
| A2 PR18 | `59e84cef19cc805be588cf67873ffb00ad90f55f` | ancestor of H1 base |
| A3 PR21 | `de4b2682410d4f17b4c4f03e48f582e7e05b4918` | ancestor of H1 base |
| P0.7 PR16 | `8f159da6c15849a0ca290e0e5b2773d8a0a40f54` | separately fetched/read; NOT merged |
| P0.6 PR13 | `fe994e698fe508b99eb9cb24e144d5d4ff5bdafc` | existing partial source provenance; NOT merged |
| original Core reference | `eafd75c9243c12657255564cabdf3642b0ac8dbe` | complete Git/release authority NOT_CONFIRMED |

Actual PR22 was already beyond user checkpoint `fb34fc92a74bc5cdd31a87845664cb1d062f4b62`. An isolated H1 worktree/branch was created from the verified latest SHA; PR22 is not modified. A1.1/A2/A3 were not stacked again. Langfuse19/20 are separate and excluded. Existing `.github/workflows` are manually gated; no workflow was registered, dispatched or edited by H1.

Read at exact PR16 SHA: `p07-integration/CORE-RECOVERY.md` states **FULL_REGRESSION_BLOCKED**, no complete original Core eafd… in inspected authorized sources. `p06-security-fixes/source-pins.json` explicitly sets `Core_Git_object_verified:false` and calls the tree a byte-verified PR11 closure, not a full Core checkout. Missing original build scripts and historical559-test dependencies are listed there. These are candidate-source findings, not proof that an inaccessible original repository cannot exist.

The historical eafd… candidate reference is not a confirmed production revision14 commit. Therefore the canonical production Core location/release14 source cannot be established from the available advertised Lab branches or manifests. H1 does not relabel the derivative Core, mint substitute owner proof, run its SQL against PostgreSQL, or claim559 production tests. Existing C5 Engine source and SDK pins remain unchanged, verified by Git diff and ancestry.

Infrastructure previously present: synthetic manual GitHub workflows, loopback A3 server, local SQLite Runtime/anchors, dormant SDK/Broker contracts and host-owned GitHub GET adapter. No approved VPS, production PostgreSQL/Redis migration target or public ingress existed in this source baseline. H1 adds only the isolated Docker kit and its own new `hub` schema.

Reproduced image versions: Python3.12.14, PostgreSQL17.11, Redis7.4.12, Caddy2.11.7, each official image pinned by observed manifest digest in Compose/Dockerfiles. Pinning is reproducibility, not a claim of a vulnerability-free image or long-term patch policy. Driver psycopg/psycopg-binary3.2.12 + typing-extensions4.15.0 are hash-locked for Linux amd64/Python3.12; wheel preparation verifies hashes and build network is disabled. Optional SDK source remains official0.24.0 at `0dc4cf152bff1f50bdc0e41f28808563406545b2`.

Cloud runtime skill lookup was unavailable; no skill instructions are claimed read. Current environment readiness metadata reported an unrestricted managed network and no configured application secrets. Docker socket access required authorized local escalation; Docker28.4.0/Compose2.40.3 were actually used. Initial dependency TLS failure was resolved with the existing managed trusted CA, without disabling verification. Container-local traffic explicitly avoids inherited proxies; ingress/health and HTTP tests use direct isolated/loopback routes. No production credential was read or transferred.
