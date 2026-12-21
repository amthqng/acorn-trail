#!/usr/bin/env bash
# Protect later trusted steps from files the coding agent can write but git
# does not track (.git metadata, gitignored inputs/, artifacts/, node_modules/).
#
#   snapshot  Print step outputs describing the trusted state before the agent runs.
#   restore   After the agent: fail if inputs/ changed, restore git metadata,
#             drop stale verdict files, and remove node_modules for a clean reinstall.
#             Expects TRUSTED_INPUTS_SHA, TRUSTED_GIT_CONFIG, TRUSTED_GIT_EXCLUDE.
set -euo pipefail
cd "$(dirname "$0")/.."

inputs_sha(){ find inputs -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1; }
b64(){ if [ -f "$1" ]; then base64 -w0 < "$1"; fi; }

case "${1:-}" in
  snapshot)
    test -d inputs
    echo "inputs_sha=$(inputs_sha)"
    echo "git_config=$(b64 .git/config)"
    echo "git_exclude=$(b64 .git/info/exclude)"
    ;;
  restore)
    : "${TRUSTED_INPUTS_SHA:?missing}" "${TRUSTED_GIT_CONFIG:?missing}"
    if [ "$(inputs_sha)" != "$TRUSTED_INPUTS_SHA" ]; then
      echo "::error::inputs/ changed while the coding agent ran; refusing to continue"; exit 1
    fi
    # Git config can run commands (core.fsmonitor, core.hooksPath, aliases, filters)
    # and hooks run on commit/push, so put back the pre-agent copies.
    printf '%s' "$TRUSTED_GIT_CONFIG" | base64 -d > .git/config
    mkdir -p .git/info
    printf '%s' "${TRUSTED_GIT_EXCLUDE:-}" | base64 -d > .git/info/exclude
    rm -rf .git/hooks && mkdir .git/hooks
    # Verdicts and evidence must come from the trusted steps that write them.
    rm -f artifacts/implementation/{status.txt,visual-verdict.txt,review-verdict.txt,uat.md,qa-evidence.txt,visual-review.md}
    rm -rf artifacts/implementation/visual-qa
    # Dependencies installed before the agent ran are no longer trusted.
    rm -rf node_modules orchestration/node_modules
    echo "Restored trusted git metadata and cleared agent-writable dependencies."
    ;;
  *) echo "usage: $0 snapshot|restore" >&2; exit 2 ;;
esac
