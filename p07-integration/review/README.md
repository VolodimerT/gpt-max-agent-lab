# Claude review distribution

Payload Git commit: `2cb4e6fd72a836434056271b167b2ae87d3ad7ff`. This is a Lab payload commit, not the missing original Core commit.

ZIP SHA256: `83c89918c700f67c539a285697473273260df596cac170828f955691238491ac`. Repeated git archive exports from that commit are byte-identical. `artifact.json` records byte count, CRC/path/symlink checks, exact standalone commands and log hashes.

The ZIP contains the committed P07 payload and original PR13 package. It excludes this later distribution directory to avoid self-reference. The root P07 SHA256SUMS inside the ZIP covers that payload; review/SHA256SUMS separately covers distribution files. No source changes follow the tested payload.

Fresh unpacked validation passes checksums before/after locked dependency installation, Node package verification, Python normal/-O/PYTHONOPTIMIZE source reconstruction, retained signed fixture proof, 19 dependency-free verifier tests (a subset of the70 harness checks) and repeated builds from both package root and core/. Both directories reproduce SHA256 `1bbf22af8290e2fde085f18b9a1275dac3b9ca1e2016d46e11c1566868e34298` /389753 bytes in both the working checkout and fresh ZIP.

The full original Core and559-test regression remain FULL_REGRESSION_BLOCKED. Core395 and harness70 are local synthetic results. No real SDK, provider, owner grant, Actions job, production action or independent physical-owner/service/OS attestation is implied.

Follow ../REPRODUCE.md and ../CORE-RECOVERY.md for review and remaining acceptance gates. A Git diff whitespace check flags preserved raw Node failure-log whitespace and the original Worker trailing blank line; those archived bytes were deliberately not reformatted. The new portable-helper delta passes diff-check.
