#!/bin/bash
set -euo pipefail

# =================================================================
# Test runner for check-tag.sh
# =================================================================
# Runs BATS tests in a container with all required dependencies
# =================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Running check-tag.sh tests..."

docker run --rm \
  -v "${SCRIPT_DIR}:/code:ro" \
  -w /code \
  alpine:3.22 \
  sh -c '
    # Install dependencies
    apk add --no-cache bash bats jq curl > /dev/null 2>&1

    # Run tests
    bats scripts/
  '
