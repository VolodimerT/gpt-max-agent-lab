#!/bin/sh
# Usage: sh scripts/prepare-wheels.sh [/path/to/trusted-ca-bundle.crt]
set -eu
cd "$(dirname "$0")/.."
mkdir -p .wheels
if [ "$#" -eq 1 ]; then
  docker run --rm -v "$PWD:/out" -v "$1:/trusted-ca.crt:ro" -e PIP_CERT=/trusted-ca.crt python:3.12.14-slim@sha256:f77ac9e44ae96ef2c90b8053ea08c31f8be030f824196b0ae4db6d462c84e51f pip download --require-hashes --only-binary=:all: --dest /out/.wheels -r /out/requirements.lock
else
  docker run --rm -v "$PWD:/out" python:3.12.14-slim@sha256:f77ac9e44ae96ef2c90b8053ea08c31f8be030f824196b0ae4db6d462c84e51f pip download --require-hashes --only-binary=:all: --dest /out/.wheels -r /out/requirements.lock
fi
