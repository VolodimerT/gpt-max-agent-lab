# Pinned A1.1 review artifact

ZIP payload commit: 502503c36472742aacff388a8c2d83dd10aa3f9b.
Tested implementation: 0a26adb01dfe6646d400aa069d8a3db42f1dd821.
artifact.json supplies SHA256, upstream/base pins and fresh-unpack checks.
The later artifact-only Git commit adds review/; it does not change tested runtime files.
Root SHA256SUMS intentionally excludes review/ to avoid recursive ZIP hashing.

Reproduce from a Git checkout containing the payload commit (public downloads not needed):

```sh
python3 agent-engine-a1/review/package_review.py --repo . --output /tmp/a11-repacked
```

The ZIP holds exact agent-engine-a1 source/docs/evidence at its payload commit,
including historical PR15 evidence labelled as historical, current A1.1 traces,
hashed SDK lock/source pins and a source-only patch applicable to exact PR15 base.
It excludes runtime databases, installed dependencies and real private data/keys.
Fresh checks are external to the already sealed ZIP; log hashes are in artifact.json/fresh-checks.json.
Repeated Git exports were byte-identical; fresh tests repeat the existing80, not new tests.
