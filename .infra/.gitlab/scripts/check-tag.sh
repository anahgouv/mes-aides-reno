#!/bin/bash
set -euo pipefail

# =============================================================================
# check-tag.sh - Validate RC tag for production release promotion
# =============================================================================
#
# PURPOSE:
#   This script is a critical part of the release workflow. It ensures that
#   when promoting a Release Candidate (RC) image to production, we use the
#   exact same image that was tested in staging - no rebuild, no risk.
#
# RELEASE WORKFLOW:
#   1. Developer creates RC tag (e.g., 1.0.0-rc.1) on a commit
#   2. CI builds and pushes Docker image tagged as 1.0.0-rc.1
#   3. Image is deployed to staging/recette for validation
#   4. Once validated, developer creates production tag (e.g., 1.0.0) on SAME commit
#   5. CI runs this script to find the RC tag associated with that commit
#   6. CI retags the existing RC image as production (no rebuild!)
#
# WHY THIS MATTERS:
#   - Guarantees traceability: production image = exact image tested in staging
#   - Prevents "it worked in staging" issues caused by rebuilding
#   - Fails fast if no RC exists or if multiple RCs create ambiguity
#
# GITLAB API USED:
#   GET /projects/:id/repository/commits/:sha/refs?type=tag
#   Returns all tags pointing to a specific commit
#
# EXIT CODES:
#   0 - Success: exactly one matching RC tag found (printed to stdout)
#   1 - Error: no RC tag, multiple RC tags, API error, or invalid arguments
#
# =============================================================================

Help() {
  cat <<'EOF'
check-tag.sh - Find the RC tag to promote for a production release

USAGE:
  check-tag.sh -c <commit> -a <auth_header> -u <gitlab_url> -i <project_id> -t <tag>

REQUIRED OPTIONS:
  -c <commit>       Commit SHA to verify (the commit being released)
  -a <auth_header>  GitLab authentication header (e.g., 'PRIVATE-TOKEN: xxx')
  -u <gitlab_url>   GitLab API base URL (e.g., 'https://gitlab.com/api/v4/projects/')
  -i <project_id>   GitLab project ID (numeric or URL-encoded path)
  -t <tag>          Target release version (e.g., '1.0.0')

OTHER OPTIONS:
  -h                Display this help message

EXAMPLE:
  # Find RC tag for releasing version 1.0.0
  ./check-tag.sh \
    -c "abc123def456" \
    -a "PRIVATE-TOKEN: glpat-xxxx" \
    -u "https://gitlab.com/api/v4/projects/" \
    -i "12345" \
    -t "1.0.0"

  # Output on success: 1.0.0-rc.1
  # This RC image can then be retagged as 1.0.0 for production

GITLAB CI USAGE:
  release:
    script:
      - PROMOTABLE=$(./check-tag.sh -c ${CI_COMMIT_SHA} -a "${AUTH}" -u "${CI_API_V4_URL}/projects/" -i ${CI_PROJECT_ID} -t ${CI_COMMIT_TAG})
      - docker pull myimage:${PROMOTABLE}
      - docker tag myimage:${PROMOTABLE} myimage:${CI_COMMIT_TAG}
      - docker push myimage:${CI_COMMIT_TAG}
EOF
}

# =============================================================================
# Argument Parsing
# =============================================================================

commit=""
auth=""
baseUrl=""
projectId=""
tag=""

if [[ $# -eq 0 ]]; then
  echo "Error: No arguments supplied" >&2
  Help
  exit 1
fi

while getopts ":hc:a:u:i:t:" flag; do
  case $flag in
    h)
      Help
      exit 0
      ;;
    c) commit="${OPTARG}" ;;
    a) auth="${OPTARG}" ;;
    u) baseUrl="${OPTARG}" ;;
    i) projectId="${OPTARG}" ;;
    t) tag="${OPTARG}" ;;
    :)
      echo "Error: Option '-${OPTARG}' requires an argument" >&2
      Help
      exit 1
      ;;
    *)
      echo "Error: Unknown option '-${OPTARG}'" >&2
      Help
      exit 1
      ;;
  esac
done

# =============================================================================
# Parameter Validation
# =============================================================================

missing_params=()
[[ -z "${commit}" ]] && missing_params+=("commit (-c)")
[[ -z "${auth}" ]] && missing_params+=("auth (-a)")
[[ -z "${baseUrl}" ]] && missing_params+=("baseUrl (-u)")
[[ -z "${projectId}" ]] && missing_params+=("projectId (-i)")
[[ -z "${tag}" ]] && missing_params+=("tag (-t)")

if [[ ${#missing_params[@]} -gt 0 ]]; then
  echo "Error: Missing required parameters: ${missing_params[*]}" >&2
  Help
  exit 1
fi

# =============================================================================
# GitLab API Call
# =============================================================================

url="${baseUrl}${projectId}/repository/commits/${commit}/refs?type=tag"

http_response=$(curl --silent --write-out "HTTPSTATUS:%{http_code}" --header "${auth}" "${url}") || {
  echo "Error: curl command failed" >&2
  exit 1
}

# Parse response: separate body from status code
http_body="${http_response%HTTPSTATUS:*}"
http_status="${http_response##*HTTPSTATUS:}"

if [[ "${http_status}" -ne 200 ]]; then
  echo "Error: GitLab API returned HTTP ${http_status}" >&2
  echo "Response: ${http_body}" >&2
  exit 1
fi

# =============================================================================
# Parse Response and Find Matching RC Tag
# =============================================================================

# Use jq to find tags matching pattern: <version>-rc.<number>
# Example: for tag="1.0.0", matches "1.0.0-rc.1", "1.0.0-rc.2", etc.
if ! mapfile -t response < <(echo "${http_body}" | jq -r --arg v "${tag}-rc.*" '.[].name | match($v; "g") | .string' 2>/dev/null); then
  echo "Error: Failed to parse GitLab API response" >&2
  exit 1
fi

# =============================================================================
# Validate Results
# =============================================================================

if [[ ${#response[@]} -gt 1 ]]; then
  echo "Error: This commit contains multiple RC references: ${response[*]}" >&2
  echo "Cannot determine which one to promote." >&2
  exit 1
fi

if [[ ${#response[@]} -eq 0 ]] || [[ -z "${response[0]}" ]]; then
  echo "Error: This commit doesn't contain any RC tag matching '${tag}-rc.*'" >&2
  exit 1
fi

# =============================================================================
# Output
# =============================================================================

echo "${response[0]}"
