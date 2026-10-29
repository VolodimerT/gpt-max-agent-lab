# A2 review delivery

Exact payload23693f927ada9a881b4bc81067c0ab0e7c8ea19c.
Tested codebd2eef4ca7c4e736da8c14a549601e9a43133e57.
Later artifact-only commit adds this folder; runtime bytes unchanged.
artifact.json supplies ZIP SHA256 and source/testing pins.
Root SHA256SUMS excludes review directories to avoid recursive ZIP sealing.

Reproduce identical Git export:

```sh
python3 agent-engine-a1/review-a2/package.py --repo . --output /tmp/a2-repacked
```

ZIP contains full current source/tests/pins/docs and synthetic traces,
A2-CODE.patch against exact A1.1 base, file lists and hash manifests.
No runtime databases, installed SDK/dependencies or real user data/credentials.
Fresh unpack tests/portable checks remain outside already-sealed ZIP.
LIVE_NOT_CONNECTED. SECURITY_HOLD. No deploy/merge/Actions/paid calls.
