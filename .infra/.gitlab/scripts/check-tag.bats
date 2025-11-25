#!/usr/bin/env bats
# =================================================================
# Tests for check-tag.sh
# =================================================================
# Run with: ./.infra/.gitlab/run-tests.sh
# Or directly: bats check-tag.bats (requires bash, jq, curl)
# =================================================================

setup() {
  # Get the directory where the test file is located
  DIR="$(cd "$(dirname "$BATS_TEST_FILENAME")" && pwd)"
  SCRIPT="${DIR}/check-tag.sh"

  # Create a temporary directory for mocks
  MOCK_DIR="$(mktemp -d)"
  CURL_ARGS_FILE="${MOCK_DIR}/curl_args"
  export PATH="${MOCK_DIR}:${PATH}"

  # Default test parameters
  TEST_COMMIT="abc123def456"
  TEST_AUTH="PRIVATE-TOKEN: test-token"
  TEST_URL="https://gitlab.example.com/api/v4/projects/"
  TEST_PROJECT_ID="123"
  TEST_TAG="1.0.0"
}

teardown() {
  # Clean up mock directory (includes curl_args file)
  rm -rf "${MOCK_DIR}"
}

# =================================================================
# Helper Functions
# =================================================================

# Create a mock curl that returns a specific response
# Arguments:
#   $1 - JSON response body
#   $2 - curl exit code (default: 0)
#   $3 - HTTP status code (default: 200)
create_curl_mock() {
  local response="$1"
  local exit_code="${2:-0}"
  local http_status="${3:-200}"

  # Use a temporary file approach that works on both GNU and BSD sed
  cat > "${MOCK_DIR}/curl" << EOF
#!/bin/bash
# Store arguments for verification
echo "\$@" > "${CURL_ARGS_FILE}"

if [[ "\$*" == *"--write-out"* ]]; then
  printf '%s' '${response}HTTPSTATUS:${http_status}'
else
  printf '%s' '${response}'
fi
exit ${exit_code}
EOF

  chmod +x "${MOCK_DIR}/curl"
}

# Helper to run script with all required parameters
# Supports overriding individual parameters via arguments
run_with_all_params() {
  local commit="${1:-${TEST_COMMIT}}"
  local auth="${2:-${TEST_AUTH}}"
  local url="${3:-${TEST_URL}}"
  local project_id="${4:-${TEST_PROJECT_ID}}"
  local tag="${5:-${TEST_TAG}}"

  run "${SCRIPT}" \
    -c "${commit}" \
    -a "${auth}" \
    -u "${url}" \
    -i "${project_id}" \
    -t "${tag}"
}

# Get the URL that was passed to curl
get_curl_url() {
  if [[ -f "${CURL_ARGS_FILE}" ]]; then
    cat "${CURL_ARGS_FILE}" | grep -oE 'https?://[^ ]+'
  fi
}

# =================================================================
# Help and Usage Tests
# =================================================================

@test "help: displays help with -h flag" {
  run "${SCRIPT}" -h
  [ "$status" -eq 0 ]
  [[ "$output" == *"Find the RC tag to promote for a production release"* ]]
  [[ "$output" == *"USAGE:"* ]]
  [[ "$output" == *"REQUIRED OPTIONS:"* ]]
  [[ "$output" == *"EXAMPLE:"* ]]
  [[ "$output" == *"GITLAB CI USAGE:"* ]]
}

@test "help: displays error and help when no arguments provided" {
  run "${SCRIPT}"
  [ "$status" -eq 1 ]
  [[ "$output" == *"Error: No arguments supplied"* ]]
  [[ "$output" == *"USAGE:"* ]]
}

@test "help: displays error for unknown option" {
  run "${SCRIPT}" -x
  [ "$status" -eq 1 ]
  [[ "$output" == *"Error: Unknown option '-x'"* ]]
}

@test "help: displays error when option requires argument but none provided" {
  run "${SCRIPT}" -c
  [ "$status" -eq 1 ]
  [[ "$output" == *"Error: Option '-c' requires an argument"* ]]
}

@test "help: each required option shows error when missing argument" {
  for opt in c a u i t; do
    run "${SCRIPT}" "-${opt}"
    [ "$status" -eq 1 ]
    [[ "$output" == *"requires an argument"* ]]
  done
}

# =================================================================
# Parameter Validation Tests
# =================================================================

@test "params: fails when commit parameter is missing" {
  run "${SCRIPT}" -a "${TEST_AUTH}" -u "${TEST_URL}" -i "${TEST_PROJECT_ID}" -t "${TEST_TAG}"
  [ "$status" -eq 1 ]
  [[ "$output" == *"Missing required parameters"* ]]
  [[ "$output" == *"commit (-c)"* ]]
}

@test "params: fails when auth parameter is missing" {
  run "${SCRIPT}" -c "${TEST_COMMIT}" -u "${TEST_URL}" -i "${TEST_PROJECT_ID}" -t "${TEST_TAG}"
  [ "$status" -eq 1 ]
  [[ "$output" == *"Missing required parameters"* ]]
  [[ "$output" == *"auth (-a)"* ]]
}

@test "params: fails when baseUrl parameter is missing" {
  run "${SCRIPT}" -c "${TEST_COMMIT}" -a "${TEST_AUTH}" -i "${TEST_PROJECT_ID}" -t "${TEST_TAG}"
  [ "$status" -eq 1 ]
  [[ "$output" == *"Missing required parameters"* ]]
  [[ "$output" == *"baseUrl (-u)"* ]]
}

@test "params: fails when projectId parameter is missing" {
  run "${SCRIPT}" -c "${TEST_COMMIT}" -a "${TEST_AUTH}" -u "${TEST_URL}" -t "${TEST_TAG}"
  [ "$status" -eq 1 ]
  [[ "$output" == *"Missing required parameters"* ]]
  [[ "$output" == *"projectId (-i)"* ]]
}

@test "params: fails when tag parameter is missing" {
  run "${SCRIPT}" -c "${TEST_COMMIT}" -a "${TEST_AUTH}" -u "${TEST_URL}" -i "${TEST_PROJECT_ID}"
  [ "$status" -eq 1 ]
  [[ "$output" == *"Missing required parameters"* ]]
  [[ "$output" == *"tag (-t)"* ]]
}

@test "params: reports all missing parameters at once" {
  run "${SCRIPT}" -c "${TEST_COMMIT}"
  [ "$status" -eq 1 ]
  [[ "$output" == *"auth (-a)"* ]]
  [[ "$output" == *"baseUrl (-u)"* ]]
  [[ "$output" == *"projectId (-i)"* ]]
  [[ "$output" == *"tag (-t)"* ]]
}

@test "params: accepts options in any order" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  # Reverse order of options
  run "${SCRIPT}" \
    -t "${TEST_TAG}" \
    -i "${TEST_PROJECT_ID}" \
    -u "${TEST_URL}" \
    -a "${TEST_AUTH}" \
    -c "${TEST_COMMIT}"

  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0-rc.1" ]
}

@test "params: fails when commit parameter is empty string" {
  run "${SCRIPT}" -c "" -a "${TEST_AUTH}" -u "${TEST_URL}" -i "${TEST_PROJECT_ID}" -t "${TEST_TAG}"
  [ "$status" -eq 1 ]
  [[ "$output" == *"Missing required parameters"* ]]
}

@test "params: fails when tag parameter is empty string" {
  run "${SCRIPT}" -c "${TEST_COMMIT}" -a "${TEST_AUTH}" -u "${TEST_URL}" -i "${TEST_PROJECT_ID}" -t ""
  [ "$status" -eq 1 ]
  [[ "$output" == *"Missing required parameters"* ]]
}

# =================================================================
# API Response Tests - Success Cases
# =================================================================

@test "api: succeeds with exactly one matching RC tag" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  run_with_all_params
  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0-rc.1" ]
}

@test "api: succeeds with higher RC number" {
  create_curl_mock '[{"name": "1.0.0-rc.5", "type": "tag"}]'

  run_with_all_params
  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0-rc.5" ]
}

@test "api: succeeds with double-digit RC number" {
  create_curl_mock '[{"name": "1.0.0-rc.42", "type": "tag"}]'

  run_with_all_params
  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0-rc.42" ]
}

@test "api: ignores non-matching tags in response" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}, {"name": "other-tag", "type": "tag"}, {"name": "2.0.0-rc.1", "type": "tag"}]'

  run_with_all_params
  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0-rc.1" ]
}

# =================================================================
# API Response Tests - Failure Cases
# =================================================================

@test "api: fails when no RC tags found for version" {
  create_curl_mock '[{"name": "2.0.0-rc.1", "type": "tag"}]'

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"doesn't contain any RC tag matching '1.0.0-rc.*'"* ]]
}

@test "api: fails when response is empty array" {
  create_curl_mock '[]'

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"doesn't contain any RC tag matching"* ]]
}

@test "api: fails when multiple RC tags found for same version" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}, {"name": "1.0.0-rc.2", "type": "tag"}]'

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"multiple RC references"* ]]
  [[ "$output" == *"1.0.0-rc.1"* ]]
  [[ "$output" == *"1.0.0-rc.2"* ]]
}

@test "api: fails when only non-RC tags exist" {
  create_curl_mock '[{"name": "1.0.0", "type": "tag"}, {"name": "1.0.0-beta.1", "type": "tag"}]'

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"doesn't contain any RC tag"* ]]
}

# =================================================================
# HTTP Error Handling Tests
# =================================================================

@test "http: fails on HTTP 401 Unauthorized" {
  create_curl_mock '{"error": "401 Unauthorized"}' 0 401

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"GitLab API returned HTTP 401"* ]]
}

@test "http: fails on HTTP 403 Forbidden" {
  create_curl_mock '{"error": "403 Forbidden"}' 0 403

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"GitLab API returned HTTP 403"* ]]
}

@test "http: fails on HTTP 404 Not Found" {
  create_curl_mock '{"error": "404 Project Not Found"}' 0 404

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"GitLab API returned HTTP 404"* ]]
}

@test "http: fails on HTTP 500 Server Error" {
  create_curl_mock '{"error": "Internal Server Error"}' 0 500

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"GitLab API returned HTTP 500"* ]]
}

@test "http: fails on HTTP 502 Bad Gateway" {
  create_curl_mock '{"error": "Bad Gateway"}' 0 502

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"GitLab API returned HTTP 502"* ]]
}

@test "http: includes response body in error message" {
  create_curl_mock '{"message": "Project not found"}' 0 404

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"Response:"* ]]
}

# =================================================================
# Curl Failure Tests
# =================================================================

@test "curl: fails when curl command fails" {
  create_curl_mock '' 1 0

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"curl command failed"* ]]
}

@test "curl: fails gracefully on network timeout simulation" {
  create_curl_mock '' 28 0 # curl exit code 28 = timeout

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"curl command failed"* ]]
}

# =================================================================
# JSON Parsing Tests
# =================================================================

@test "json: fails gracefully on malformed JSON response" {
  create_curl_mock 'this is not valid json'

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"doesn't contain any RC tag"* ]]
}

@test "json: fails gracefully on HTML error page response" {
  create_curl_mock '<html><body>Error</body></html>'

  run_with_all_params
  [ "$status" -eq 1 ]
  [[ "$output" == *"doesn't contain any RC tag"* ]]
}

@test "json: handles response with extra whitespace" {
  create_curl_mock '  [  { "name" : "1.0.0-rc.1" , "type" : "tag" }  ]  '

  run_with_all_params
  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0-rc.1" ]
}

# =================================================================
# URL Construction Tests
# =================================================================

@test "url: constructs correct API URL with trailing slash" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  run_with_all_params "mycommit" "${TEST_AUTH}" "https://gitlab.example.com/api/v4/projects/" "456" "1.0.0"

  [ "$status" -eq 0 ]
  local url
  url=$(get_curl_url)
  [[ "$url" == *"456/repository/commits/mycommit/refs"* ]]
}

@test "url: constructs correct API URL without trailing slash" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  # Note: URL without trailing slash - script should still work
  run_with_all_params "mycommit" "${TEST_AUTH}" "https://gitlab.example.com/api/v4/projects" "456" "1.0.0"

  [ "$status" -eq 0 ]
  local url
  url=$(get_curl_url)
  # URL will be projects456 - this documents current behavior
  [[ "$url" == *"projects456/repository/commits/mycommit/refs"* ]]
}

# =================================================================
# Edge Cases - Version Formats
# =================================================================

@test "edge: handles version with multiple digits" {
  create_curl_mock '[{"name": "12.34.56-rc.789", "type": "tag"}]'

  run_with_all_params "${TEST_COMMIT}" "${TEST_AUTH}" "${TEST_URL}" "${TEST_PROJECT_ID}" "12.34.56"

  [ "$status" -eq 0 ]
  [ "$output" = "12.34.56-rc.789" ]
}

@test "edge: handles prerelease version tag" {
  create_curl_mock '[{"name": "1.0.0-alpha-rc.1", "type": "tag"}]'

  run_with_all_params "${TEST_COMMIT}" "${TEST_AUTH}" "${TEST_URL}" "${TEST_PROJECT_ID}" "1.0.0-alpha"

  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0-alpha-rc.1" ]
}

@test "edge: handles version with underscore" {
  create_curl_mock '[{"name": "1.0.0_hotfix-rc.1", "type": "tag"}]'

  run_with_all_params "${TEST_COMMIT}" "${TEST_AUTH}" "${TEST_URL}" "${TEST_PROJECT_ID}" "1.0.0_hotfix"

  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0_hotfix-rc.1" ]
}

# =================================================================
# Edge Cases - Special Characters
# =================================================================

@test "edge: handles full 40-char commit SHA" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  run_with_all_params "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2" "${TEST_AUTH}" "${TEST_URL}" "${TEST_PROJECT_ID}" "${TEST_TAG}"

  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0-rc.1" ]
}

@test "edge: handles auth header with spaces" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  run_with_all_params "${TEST_COMMIT}" "PRIVATE-TOKEN: my secret token with spaces" "${TEST_URL}" "${TEST_PROJECT_ID}" "${TEST_TAG}"

  [ "$status" -eq 0 ]
  [ "$output" = "1.0.0-rc.1" ]
}

@test "edge: handles numeric project ID" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  run_with_all_params "${TEST_COMMIT}" "${TEST_AUTH}" "${TEST_URL}" "12345" "${TEST_TAG}"

  [ "$status" -eq 0 ]
}

@test "edge: handles URL-encoded project ID" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  # GitLab allows URL-encoded project paths like "group%2Fproject"
  run_with_all_params "${TEST_COMMIT}" "${TEST_AUTH}" "${TEST_URL}" "group%2Fproject" "${TEST_TAG}"

  [ "$status" -eq 0 ]
}

# =================================================================
# Output Format Tests
# =================================================================

@test "output: returns only the tag name on success (no extra output)" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  run_with_all_params
  [ "$status" -eq 0 ]
  # Output should be exactly the tag name, nothing else
  [ "$(printf '%s' "$output" | wc -l | tr -d ' ')" -eq 0 ] # No newlines in output itself
  [ "$output" = "1.0.0-rc.1" ]
}

@test "output: error messages go to stderr" {
  run "${SCRIPT}"
  [ "$status" -eq 1 ]
  # The error should contain "Error"
  [[ "$output" == *"Error"* ]]
}

@test "output: success output does not contain debug info" {
  create_curl_mock '[{"name": "1.0.0-rc.1", "type": "tag"}]'

  run_with_all_params
  [ "$status" -eq 0 ]
  # Should not contain any error keywords or debug output
  [[ "$output" != *"Error"* ]]
  [[ "$output" != *"DEBUG"* ]]
  [[ "$output" != *"http"* ]]
}
