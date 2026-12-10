#!/usr/bin/env bash
# Run tests that execute agent-written code (index.html via node:vm, or
# tests/feature-*.test.cjs) away from the runner: read-only workspace,
# no network, no environment secrets, no access to .git credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
test "$#" -gt 0 || { echo "usage: $0 test-file..." >&2; exit 2; }
image=mcr.microsoft.com/playwright:v1.56.1-noble
mkdir -p artifacts
docker run --rm --network none --shm-size=1g \
  --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /tmp:exec --tmpfs /w/.git -e HOME=/tmp \
  -v "$PWD:/w:ro" --tmpfs /w/artifacts -w /w \
  "$image" node --test "$@"
