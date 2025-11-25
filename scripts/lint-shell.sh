#!/bin/bash
set -euo pipefail

# =============================================================================
# lint-shell.sh - Run shellcheck and shfmt locally (mirrors GitLab CI jobs)
# =============================================================================
#
# Uses the same Docker images and commands as the CI pipeline to ensure
# consistent results between local development and CI.
#
# =============================================================================

# Images matching .infra/.gitlab/.gitlab-ci.yml
SHELLCHECK_IMAGE="koalaman/shellcheck-alpine:v0.11.0"
SHFMT_IMAGE="mvdan/shfmt:v3.12.0-alpine"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

usage() {
  cat <<'EOF'
lint-shell.sh - Lint shell scripts locally (mirrors CI)

USAGE:
  ./scripts/lint-shell.sh [OPTIONS]

OPTIONS:
  -a, --all         Run both shellcheck and shfmt (default)
  -c, --check       Run shellcheck only
  -f, --format      Run shfmt only
  -F, --fix         Run shfmt in write mode (auto-fix formatting)
  -h, --help        Show this help message

EXAMPLES:
  ./scripts/lint-shell.sh           # Run all checks
  ./scripts/lint-shell.sh -c        # Run shellcheck only
  ./scripts/lint-shell.sh -f        # Check formatting only
  ./scripts/lint-shell.sh -F        # Auto-fix formatting issues
EOF
}

# Check Docker is available
check_docker() {
  if ! command -v docker &>/dev/null; then
    echo -e "${RED}Error: Docker is not installed or not in PATH${NC}" >&2
    exit 1
  fi
}

# Check we're at project root (where package.json exists)
check_project_root() {
  if [[ ! -f "package.json" ]]; then
    echo -e "${RED}Error: Must be run from project root (package.json not found)${NC}" >&2
    exit 1
  fi
}

# Find command (same as CI)
FIND_CMD='find . -name "*.sh" -not -path "./.git/*" -not -path "./node_modules/*" -print0'

run_shellcheck() {
  echo -e "${YELLOW}Running shellcheck...${NC}"
  if docker run --rm -v "$(pwd):/mnt" -w /mnt "${SHELLCHECK_IMAGE}" \
    sh -c "${FIND_CMD} | xargs -0 shellcheck --severity=warning"; then
    echo -e "${GREEN}✓ shellcheck passed${NC}"
    return 0
  else
    echo -e "${RED}✗ shellcheck failed${NC}"
    return 1
  fi
}

run_shfmt() {
  local fix_mode="${1:-false}"
  local shfmt_flags="-d -i 2 -ci"

  if [[ "${fix_mode}" == "true" ]]; then
    echo -e "${YELLOW}Running shfmt (fix mode)...${NC}"
    shfmt_flags="-w -i 2 -ci"
  else
    echo -e "${YELLOW}Running shfmt (check mode)...${NC}"
  fi

  if docker run --rm -v "$(pwd):/mnt" -w /mnt "${SHFMT_IMAGE}" \
    sh -c "${FIND_CMD} | xargs -0 shfmt ${shfmt_flags}"; then
    if [[ "${fix_mode}" == "true" ]]; then
      echo -e "${GREEN}✓ shfmt formatting applied${NC}"
    else
      echo -e "${GREEN}✓ shfmt passed${NC}"
    fi
    return 0
  else
    echo -e "${RED}✗ shfmt failed${NC}"
    return 1
  fi
}

main() {
  local do_shellcheck=false
  local do_shfmt=false
  local fix_mode=false

  # Default: run all
  if [[ $# -eq 0 ]]; then
    do_shellcheck=true
    do_shfmt=true
  fi

  while [[ $# -gt 0 ]]; do
    case "$1" in
      -a | --all)
        do_shellcheck=true
        do_shfmt=true
        shift
        ;;
      -c | --check)
        do_shellcheck=true
        shift
        ;;
      -f | --format)
        do_shfmt=true
        shift
        ;;
      -F | --fix)
        do_shfmt=true
        fix_mode=true
        shift
        ;;
      -h | --help)
        usage
        exit 0
        ;;
      *)
        echo -e "${RED}Error: Unknown option '$1'${NC}" >&2
        usage
        exit 1
        ;;
    esac
  done

  check_docker
  check_project_root

  local exit_code=0

  if [[ "${do_shellcheck}" == "true" ]]; then
    run_shellcheck || exit_code=1
    echo ""
  fi

  if [[ "${do_shfmt}" == "true" ]]; then
    run_shfmt "${fix_mode}" || exit_code=1
  fi

  if [[ ${exit_code} -eq 0 ]]; then
    echo -e "\n${GREEN}All checks passed!${NC}"
  else
    echo -e "\n${RED}Some checks failed${NC}"
  fi

  exit ${exit_code}
}

main "$@"
