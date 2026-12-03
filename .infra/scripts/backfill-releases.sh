#!/usr/bin/env bash
# =============================================================================
# Rattrapage des releases GitLab pour les tags de production existants
# =============================================================================
#
# CONTEXTE :
# Le job CI `gitlab-release` ne se déclenche que sur les nouveaux tags : un
# pipeline de tag utilise le .gitlab-ci.yml du commit taggé, qui n'a pas ce
# job pour les anciens tags. Ce script génère (ou crée) les releases GitLab
# des tags passés avec la même configuration JReleaser que la CI.
#
# Par défaut, rien n'est créé : les changelogs sont seulement générés dans un
# dossier local pour relecture. La création réelle demande --create.
#
# Usage :
#   .infra/scripts/backfill-releases.sh [--create] [--min-version X.Y.Z] [tag1] ...
#
# Arguments :
#   tag1, tag2, ...  Tags à traiter (format X.Y.Z). Sans argument : tous les
#                    tags stables >= --min-version.
#
# Options :
#   --create             Crée (ou remplace) réellement les releases GitLab.
#                        Requiert JRELEASER_GITLAB_TOKEN (scope api).
#   --min-version X.Y.Z  Plus petite version traitée (défaut : 1.0.0).
#   --out DIR            Dossier des changelogs générés (défaut : /tmp/changelogs-backfill).
#
# Variables d'environnement :
#   JRELEASER_GITLAB_TOKEN  Token personnel GitLab (scope api), requis avec --create.
#   GITLAB_PROJECT_URL      URL du projet (défaut : remote `origin`), utilisée par
#                           JReleaser pour identifier le projet GitLab.
#
# Exemples :
#   .infra/scripts/backfill-releases.sh                       # dry-run, tout >= 1.0.0
#   .infra/scripts/backfill-releases.sh 1.0.9 1.1.0           # dry-run, ces tags
#   JRELEASER_GITLAB_TOKEN=... .infra/scripts/backfill-releases.sh --create 1.1.0
#
# =============================================================================

set -euo pipefail

# Doit rester aligné sur le job `gitlab-release` de .gitlab-ci.yml
readonly JRELEASER_VERSION="1.27.0"
readonly JRELEASER_SHA256="ed2c86583cca6fdbb9baaeaa2f135a10f7a74092b6200e0d604738b22c6bd52f"

usage() {
  echo "Usage: $0 [--create] [--min-version X.Y.Z] [--out DIR] [tag1] [tag2] ..."
  echo ""
  echo "Sans --create : génère les changelogs sans rien créer (dry-run)."
  echo "Avec --create : crée ou remplace les releases GitLab (JRELEASER_GITLAB_TOKEN requis)."
  exit 1
}

CREATE=false
MIN_VERSION="1.0.0"
OUT_DIR="/tmp/changelogs-backfill"
REQUESTED_TAGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --create)
      CREATE=true
      shift
      ;;
    --min-version)
      MIN_VERSION="${2:-}"
      shift 2 || usage
      ;;
    --out)
      OUT_DIR="${2:-}"
      shift 2 || usage
      ;;
    --help | -h)
      usage
      ;;
    -*)
      echo "ERROR: Option inconnue: $1"
      usage
      ;;
    *)
      REQUESTED_TAGS+=("$1")
      shift
      ;;
  esac
done

is_semver() { [[ "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; }

if ! is_semver "${MIN_VERSION}"; then
  echo "ERROR: --min-version invalide: ${MIN_VERSION}"
  exit 1
fi
for tag in "${REQUESTED_TAGS[@]}"; do
  if ! is_semver "${tag}"; then
    echo "ERROR: Format de tag invalide: ${tag} (attendu: X.Y.Z)"
    exit 1
  fi
done
if [[ "${CREATE}" == "true" && -z "${JRELEASER_GITLAB_TOKEN:-}" ]]; then
  echo "ERROR: JRELEASER_GITLAB_TOKEN est requis avec --create"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$(dirname "${SCRIPT_DIR}")")"
readonly SCRIPT_DIR PROJECT_DIR
readonly CONFIG_FILE="${PROJECT_DIR}/.infra/jreleaser/jreleaser.yml"
readonly WORK_DIR="/tmp/backfill-releases"
readonly CLONE_DIR="${WORK_DIR}/clone"
readonly JAR="${WORK_DIR}/jreleaser-tool-provider-${JRELEASER_VERSION}.jar"

trap 'rm -rf "${CLONE_DIR}"' EXIT

# JReleaser (JGit) ne gère pas les worktrees : il faut un vrai clone.
# `origin` est remplacé par l'URL du projet GitLab, que JReleaser utilise
# pour identifier le projet.
PROJECT_URL="${GITLAB_PROJECT_URL:-$(git -C "${PROJECT_DIR}" remote get-url origin)}"
rm -rf "${CLONE_DIR}"
mkdir -p "${WORK_DIR}" "${OUT_DIR}"
git clone --quiet "${PROJECT_DIR}" "${CLONE_DIR}"
git -C "${CLONE_DIR}" remote set-url origin "${PROJECT_URL}"

if [[ ! -f "${JAR}" ]]; then
  echo "Téléchargement de JReleaser ${JRELEASER_VERSION}..."
  curl -fsSL -o "${JAR}" \
    "https://github.com/jreleaser/jreleaser/releases/download/v${JRELEASER_VERSION}/jreleaser-tool-provider-${JRELEASER_VERSION}.jar"
fi
echo "${JRELEASER_SHA256}  ${JAR}" | sha256sum -c - >/dev/null

# Tags à traiter
tags=()
if [[ ${#REQUESTED_TAGS[@]} -gt 0 ]]; then
  tags=("${REQUESTED_TAGS[@]}")
else
  while IFS= read -r tag; do
    # sort -C : vrai si MIN_VERSION <= tag selon l'ordre de version
    if printf '%s\n%s\n' "${MIN_VERSION}" "${tag}" | sort -V -C; then
      tags+=("${tag}")
    fi
  done < <(git -C "${CLONE_DIR}" tag -l | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V)
fi

if [[ ${#tags[@]} -eq 0 ]]; then
  echo "Aucun tag à traiter."
  exit 0
fi

mode="dry-run"
[[ "${CREATE}" == "true" ]] && mode="création réelle"
echo "Mode: ${mode}"
echo "Tags: ${tags[*]}"
echo ""

for tag in "${tags[@]}"; do
  if ! git -C "${CLONE_DIR}" rev-parse --verify --quiet "refs/tags/${tag}" >/dev/null; then
    echo "[${tag}] introuvable : ignoré"
    continue
  fi
  git -C "${CLONE_DIR}" checkout --quiet --force "tags/${tag}"

  # Même calcul que le job CI : dernier tag stable ancêtre du tag
  previous="$(git -C "${CLONE_DIR}" describe --tags --abbrev=0 \
    --match '[0-9]*.[0-9]*.[0-9]*' --exclude '*-*' "${tag}^" 2>/dev/null || true)"
  echo "[${tag}] tag précédent: ${previous:-<aucun>}"
  if [[ -z "${previous}" ]]; then
    # Sans tag précédent, JReleaser produit un changelog vide
    echo "[${tag}] premier tag stable : ignoré (pas de changelog calculable)"
    continue
  fi

  jreleaser_cmd=(changelog --dry-run)
  [[ "${CREATE}" == "true" ]] && jreleaser_cmd=(release)

  rm -rf "${CLONE_DIR}/out"
  PREVIOUS_STABLE_TAG="${previous}" \
    JRELEASER_PROJECT_VERSION="${tag}" \
    JRELEASER_GITLAB_TOKEN="${JRELEASER_GITLAB_TOKEN:-dry-run}" \
    java -jar "${JAR}" "${jreleaser_cmd[@]}" \
    --config-file="${CONFIG_FILE}" \
    --basedir="${CLONE_DIR}" >"${OUT_DIR}/jreleaser-${tag}.log" 2>&1 || {
    echo "[${tag}] ÉCHEC, voir ${OUT_DIR}/jreleaser-${tag}.log"
    exit 1
  }

  cp "${CLONE_DIR}/out/jreleaser/release/CHANGELOG.md" "${OUT_DIR}/CHANGELOG-${tag}.md"
  echo "[${tag}] changelog: ${OUT_DIR}/CHANGELOG-${tag}.md"
done

echo ""
if [[ "${CREATE}" == "true" ]]; then
  echo "Releases créées ou remplacées : ${tags[*]}"
else
  echo "Dry-run terminé : rien n'a été créé. Relire ${OUT_DIR}/, puis relancer avec --create."
fi
