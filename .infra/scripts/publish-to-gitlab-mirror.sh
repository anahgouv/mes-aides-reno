#!/usr/bin/env bash
# =============================================================================
# Script de publication vers le repository GitLab miroir
# =============================================================================
#
# CONTEXTE :
# Ce script publie le code source vers le repository GitLab
# (git@gitlab.anah.fr:mes-aides-reno/mair.git), lui-même configuré en
# push-mirror vers le GitHub public.
#
# Il répond à l'obligation légale de publication du code source des
# applications développées par les administrations publiques (Loi pour une
# République numérique, Article 1 du CRPA).
#
# FONCTIONNEMENT (append-only) :
# Le script se greffe sur l'historique existant du repository distant et n'y
# AJOUTE que les tags non encore publiés (1 tag = 1 commit "Version X.Y.Z").
# Il ne réécrit JAMAIS l'historique :
#   - pas de `git init` from scratch, pas de `--force` ;
#   - les commits déjà publiés gardent leurs SHA ;
#   - `main` n'avance qu'en fast-forward.
# Les commits ajoutés sont déterministes : leur date est figée sur la date du
# commit taggé dans le repo source.
#
# Utilisation :
#   - en local : depuis un poste développeur (accès SSH), avec confirmation ;
#   - en CI    : job manuel `publish-mirror` sur les tags de release, avec
#                --yes et MIRROR_REPO_URL (HTTPS + token, voir la doc interne).
#
# Usage :
#   .infra/scripts/publish-to-gitlab-mirror.sh [--dry-run] [--yes] [tag1] ...
#
# Arguments :
#   tag1, tag2, ...  Tags à publier (format SemVer X.Y.Z). OPTIONNEL :
#                    sans argument, le script détecte automatiquement tous les
#                    tags locaux non encore présents sur le distant.
#
# Options :
#   --dry-run  Prépare les commits sans push et conserve le répertoire
#              de travail pour inspection manuelle.
#   --yes      Pousse sans demander de confirmation (CI).
#
# Variables d'environnement :
#   MIRROR_REPO_URL  URL du repository miroir (défaut : URL SSH de `mair`).
#                    Peut contenir des identifiants : ils sont masqués dans les logs.
#
# Exemples :
#   .infra/scripts/publish-to-gitlab-mirror.sh              # publie le delta
#   .infra/scripts/publish-to-gitlab-mirror.sh 1.0.3 1.0.4  # publie ces tags
#   .infra/scripts/publish-to-gitlab-mirror.sh --dry-run
#
# =============================================================================

set -euo pipefail

# Fonction d'aide
usage() {
  echo "Usage: $0 [--dry-run] [--yes] [tag1] [tag2] ..."
  echo ""
  echo "Arguments:"
  echo "  tag1, tag2, ...  Tags à publier (format SemVer X.Y.Z)."
  echo "                   Sans argument : détection automatique du delta"
  echo "                   (tags locaux absents du distant)."
  echo ""
  echo "Options:"
  echo "  --dry-run        Prépare les commits sans push et conserve le répertoire"
  echo "  --yes            Pousse sans demander de confirmation"
  echo "  --help, -h       Affiche cette aide"
  echo ""
  echo "Exemples:"
  echo "  $0"
  echo "  $0 1.0.3 1.0.4"
  echo "  $0 --dry-run"
  exit 1
}

# Parsing des arguments
DRY_RUN=false
ASSUME_YES=false
REQUESTED_TAGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --yes)
      ASSUME_YES=true
      shift
      ;;
    --help | -h)
      usage
      ;;
    -*)
      echo "ERROR: Option inconnue: $1"
      usage
      ;;
    *)
      # Valider le format SemVer
      if [[ ! "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
        echo "ERROR: Format de tag invalide: $1"
        echo "Format attendu: MAJOR.MINOR.PATCH (ex: 1.0.0)"
        exit 1
      fi
      REQUESTED_TAGS+=("$1")
      shift
      ;;
  esac
done

readonly DRY_RUN ASSUME_YES

# Configuration
readonly GITLAB_REPO="${MIRROR_REPO_URL:-git@gitlab.anah.fr:mes-aides-reno/mair.git}"
# URL sans identifiants, pour l'affichage
readonly GITLAB_REPO_DISPLAY="${GITLAB_REPO/\/\/*@/\/\/}"

# Utilise l'identité git locale (exécution sur poste développeur)
GIT_AUTHOR_NAME="$(git config user.name || echo "")"
GIT_AUTHOR_EMAIL="$(git config user.email || echo "")"
readonly GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL

if [[ -z "${GIT_AUTHOR_NAME}" ]] || [[ -z "${GIT_AUTHOR_EMAIL}" ]]; then
  echo "ERROR: Git user.name et user.email doivent être configurés"
  echo "  git config user.name \"Votre Nom\""
  echo "  git config user.email \"votre@email.com\""
  exit 1
fi

# Répertoires
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$(dirname "${SCRIPT_DIR}")")"
readonly SCRIPT_DIR PROJECT_DIR
readonly EXCLUDE_FILE="${PROJECT_DIR}/.infra/github-exclude.txt"
readonly WORK_DIR="/tmp/gitlab-publish-mirror"
readonly SOURCE_DIR="${WORK_DIR}/source"
readonly TARGET_DIR="${WORK_DIR}/target"

# Couleurs
readonly RED='\033[0;31m'
readonly GREEN='\033[0;32m'
readonly YELLOW='\033[1;33m'
readonly NC='\033[0m'

log_info() { echo -e "${GREEN}[INFO]${NC} $1" >&2; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1" >&2; }
log_error() { echo -e "${RED}[ERROR]${NC} $1" >&2; }

cleanup() {
  if [[ "${DRY_RUN}" == "true" ]]; then
    log_info "Mode dry-run: répertoire conservé pour inspection"
    log_info "  ${TARGET_DIR}"
    return 0
  fi
  log_info "Nettoyage des répertoires temporaires..."
  rm -rf "${WORK_DIR}"
}

trap cleanup EXIT

# Renvoie 0 si l'élément $1 figure dans la liste passée ensuite
contains() {
  local needle="$1"
  shift
  local item
  for item in "$@"; do
    [[ "${item}" == "${needle}" ]] && return 0
  done
  return 1
}

main() {
  echo "========================================"
  if [[ "${DRY_RUN}" == "true" ]]; then
    echo "  Publication GitLab miroir (DRY-RUN)"
  else
    echo "  Publication GitLab miroir (append-only)"
  fi
  echo "========================================"
  echo "Repository cible: ${GITLAB_REPO_DISPLAY}"
  echo "Auteur: ${GIT_AUTHOR_NAME} <${GIT_AUTHOR_EMAIL}>"
  if [[ "${DRY_RUN}" == "true" ]]; then
    echo "Mode: DRY-RUN (pas de push)"
  fi
  echo "========================================"
  echo ""

  # Vérifications
  if [[ ! -f "${EXCLUDE_FILE}" ]]; then
    log_error "Fichier d'exclusion non trouvé: ${EXCLUDE_FILE}"
    exit 1
  fi
  log_info "Fichier d'exclusion: ${EXCLUDE_FILE}"

  # Préparation des répertoires de travail
  log_info "Préparation des répertoires de travail..."
  rm -rf "${WORK_DIR}"
  mkdir -p "${WORK_DIR}"

  # Clone du repo source local (pour pouvoir checkout les tags sans toucher
  # à l'arbre de travail du développeur)
  log_info "Clone du repository source (local)..."
  git clone --quiet "${PROJECT_DIR}" "${SOURCE_DIR}"

  # Clone du repository distant (état actuel à conserver et compléter)
  log_info "Clone du repository distant (${GITLAB_REPO_DISPLAY})..."
  git clone --quiet "${GITLAB_REPO}" "${TARGET_DIR}"
  cd "${TARGET_DIR}"
  git config user.name "${GIT_AUTHOR_NAME}"
  git config user.email "${GIT_AUTHOR_EMAIL}"
  # Désactiver la signature GPG : ces commits sont reconstruits (synthétiques),
  # et une signature embarque un nonce qui rendrait les SHA non-déterministes.
  git config commit.gpgsign false
  git config tag.gpgSign false

  # S'assurer d'être sur main (création si le distant est vide)
  if git show-ref --verify --quiet refs/heads/main; then
    git checkout --quiet main
  else
    log_warn "Aucune branche 'main' distante : initialisation d'une branche vide"
    git checkout --quiet --orphan main
    git rm -rf --quiet . >/dev/null 2>&1 || true
  fi

  # Tags déjà publiés sur le distant
  local published_tags=()
  mapfile -t published_tags < <(git tag -l | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V)
  log_info "Tags déjà publiés sur le distant: ${published_tags[*]:-(aucun)}"

  # Tags disponibles dans le repo source (SemVer)
  local source_tags=()
  mapfile -t source_tags < <(git -C "${SOURCE_DIR}" tag -l | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V)

  # Détermination du delta à publier
  local delta=()
  if [[ ${#REQUESTED_TAGS[@]} -gt 0 ]]; then
    # Tags explicites : valider l'existence et écarter les déjà publiés
    local tag
    for tag in "${REQUESTED_TAGS[@]}"; do
      if ! contains "${tag}" "${source_tags[@]}"; then
        log_error "Tag ${tag} introuvable dans le repository source"
        exit 1
      fi
      if [[ ${#published_tags[@]} -gt 0 ]] && contains "${tag}" "${published_tags[@]}"; then
        log_warn "Tag ${tag} déjà publié : ignoré"
        continue
      fi
      delta+=("${tag}")
    done
    # Trier le delta dans l'ordre SemVer pour un ajout cohérent
    if [[ ${#delta[@]} -gt 0 ]]; then
      mapfile -t delta < <(printf '%s\n' "${delta[@]}" | sort -V)
    fi
  else
    # Détection automatique : tags source absents du distant
    local tag
    for tag in "${source_tags[@]}"; do
      if [[ ${#published_tags[@]} -gt 0 ]] && contains "${tag}" "${published_tags[@]}"; then
        continue
      fi
      delta+=("${tag}")
    done
  fi

  if [[ ${#delta[@]} -eq 0 ]]; then
    log_info "Rien à publier : le distant est déjà à jour."
    exit 0
  fi

  log_info "Tags à publier (delta): ${delta[*]}"

  # Traitement de chaque tag du delta, dans l'ordre
  local tag tag_date file_count
  for tag in "${delta[@]}"; do
    echo ""
    log_info "========== Ajout du tag ${tag} =========="

    # Checkout du tag dans le repo source
    log_info "Checkout du tag ${tag} dans la source..."
    git -C "${SOURCE_DIR}" checkout --quiet "tags/${tag}" --force

    # Date du commit taggé (pour des commits déterministes)
    tag_date="$(git -C "${SOURCE_DIR}" log -1 --format=%cI "tags/${tag}")"
    log_info "Date figée: ${tag_date}"

    # Nettoyer le contenu (sauf .git) puis recopier le snapshot filtré
    find "${TARGET_DIR}" -maxdepth 1 ! -name '.git' ! -path "${TARGET_DIR}" -exec rm -rf {} +

    log_info "Copie des fichiers (avec exclusions)..."
    rsync -a \
      --exclude-from="${EXCLUDE_FILE}" \
      "${SOURCE_DIR}/" \
      "${TARGET_DIR}/"

    file_count=$(find "${TARGET_DIR}" -type f ! -path '*/.git/*' | wc -l)
    log_info "Fichiers copiés: ${file_count}"

    # Commit (1 tag = 1 commit), date figée. --allow-empty garantit l'invariant
    # même si le contenu filtré est identique au tag précédent.
    log_info "Création du commit pour ${tag}..."
    git add -A
    GIT_AUTHOR_DATE="${tag_date}" GIT_COMMITTER_DATE="${tag_date}" \
      git commit --quiet --allow-empty -m "Version ${tag}"

    # Tag annoté, date figée également
    log_info "Création du tag ${tag}..."
    GIT_COMMITTER_DATE="${tag_date}" \
      git tag -a "${tag}" -m "Version ${tag}"

    log_info "✓ Tag ${tag} ajouté"
  done

  # Résumé
  echo ""
  log_info "========== Résumé =========="
  echo ""
  echo "Historique (du plus récent au plus ancien):"
  git log --oneline -n $((${#delta[@]} + 3))
  echo ""
  echo "Tags présents en local (cible):"
  git tag -l | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V
  echo ""
  echo "Nouveaux tags à pousser: ${delta[*]}"
  echo ""

  # Mode dry-run : afficher les infos pour inspection
  if [[ "${DRY_RUN}" == "true" ]]; then
    log_info "========== Mode DRY-RUN =========="
    log_info "Pas de push effectué."
    echo ""
    log_info "Pour inspecter :"
    echo "  cd ${TARGET_DIR}"
    echo "  git log --oneline"
    echo "  git show <commit> --stat"
    echo ""
    log_info "Pour vérifier les exclusions :"
    echo "  ls ${TARGET_DIR}/.infra 2>/dev/null || echo '.infra/ correctement exclu'"
    echo ""
    log_info "Pour nettoyer manuellement :"
    echo "  rm -rf ${WORK_DIR}"
    echo ""
    return 0
  fi

  # Push vers GitLab (append-only : fast-forward, jamais de --force)
  echo ""
  log_info "========== Push vers GitLab =========="
  log_info "Push en fast-forward de 'main' + ${#delta[@]} nouveau(x) tag(s)."
  log_info "Aucun historique existant n'est réécrit."
  echo ""
  if [[ "${ASSUME_YES}" == "true" ]]; then
    REPLY="y"
  else
    read -p "Continuer ? (y/N) " -n 1 -r
    echo ""
  fi

  if [[ "${REPLY}" =~ ^[Yy]$ ]]; then
    log_info "Push de la branche main..."
    git push origin main

    log_info "Push des nouveaux tags..."
    git push origin "${delta[@]}"

    echo ""
    log_info "========================================"
    log_info "  Publication terminée avec succès !"
    log_info "========================================"
    log_info "Repository: ${GITLAB_REPO_DISPLAY}"
    log_info "Tags ajoutés: ${delta[*]}"
    echo ""
    log_info "Vérifiez le résultat sur :"
    log_info "https://gitlab.anah.fr/mes-aides-reno/mair"
  else
    log_warn "Publication annulée"
    exit 0
  fi
}

main "$@"
