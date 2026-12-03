# Publication du code source - Fonctionnement

## Contexte

Cette publication répond à l'**obligation légale de publication du code source**
des applications développées par les administrations publiques (Loi pour une
République numérique, Article 1 du Code des relations entre le public et
l'administration - CRPA).

Le code source est consultable publiquement sur GitHub, mais **nous ne publions
jamais directement sur GitHub**. Le flux est le suivant :

```
+------------------+     +----------------------+     +------------------------+
| Repo de travail   | --> | Repo GitLab miroir    | --> | GitHub public          |
| (app, ce repo)    |     | mes-aides-reno/mair   |     | (mirroring géré par    |
|                   |     | (append-only)         |     |  le SIDP)              |
+------------------+     +----------------------+     +------------------------+
```

- **Repo de travail** (`gitlab.anah.fr/france-renov/mes-aides-reno/app`) : développement,
  historique complet, releases internes (changelog).
- **Repo GitLab miroir** (`gitlab.anah.fr/mes-aides-reno/mair`) : reçoit un commit par
  version publiée (snapshot filtré, sans éléments internes). Son mirroring vers GitHub
  public est pris en charge par le SIDP — déjà documenté de leur côté, hors périmètre
  de ce repo.

---

## 1. Release interne (automatique)

À chaque tag de production (format `X.Y.Z`), le job `gitlab-release` (stage `release`)
se déclenche automatiquement et crée une **GitLab Release** sur ce repository, avec un
changelog généré depuis les messages de commit (voir plus bas).

- Authentification : `CI_JOB_TOKEN`, fourni nativement par GitLab — aucune variable
  CI à configurer.
- Configuration : `.infra/jreleaser/jreleaser.yml` (section `release.gitlab`).
- Job : `.infra/.gitlab/.gitlab-ci.yml` (`gitlab-release`).

### Rattrapage des releases des tags passés

Le job ne se déclenche que sur les nouveaux tags (un pipeline de tag utilise le
`.gitlab-ci.yml` du commit taggé). Pour les anciens tags, utiliser en local
`.infra/scripts/backfill-releases.sh` :

```bash
# Dry-run (par défaut) : génère les changelogs dans /tmp/changelogs-backfill, sans rien créer
.infra/scripts/backfill-releases.sh [--min-version 1.0.0] [tag ...]

# Création réelle (ou remplacement) des releases GitLab
JRELEASER_GITLAB_TOKEN=<token personnel, scope api> .infra/scripts/backfill-releases.sh --create [tag ...]
```

Même configuration JReleaser et même calcul du tag précédent que la CI. Le premier tag
stable n'a pas de tag précédent : il est ignoré. Les releases créées portent la date du
jour, pas celle du tag.

### Si `CI_JOB_TOKEN` est refusé par l'API GitLab

Selon les réglages de scope des job tokens de l'instance, la création de release peut
être refusée. Dans ce cas, créer un token d'accès **Project** (Settings > Access Tokens)
avec le rôle `Maintainer` et le scope `api`, puis :

1. Ajouter une variable CI `JRELEASER_GITLAB_TOKEN_OVERRIDE` (masked, protected)
2. Dans le job `gitlab-release`, remplacer `JRELEASER_GITLAB_TOKEN="${CI_JOB_TOKEN}"`
   par `JRELEASER_GITLAB_TOKEN="${JRELEASER_GITLAB_TOKEN_OVERRIDE}"`

### Calcul du changelog et tag précédent

JReleaser calcule le changelog entre le tag releasé et le « tag précédent ». Par défaut
il retient le tag `X.Y.Z-rc.N` posé sur le même commit, ce qui donne un changelog vide.
Le job calcule donc le dernier **tag stable ancêtre** du tag releasé et le passe via
`PREVIOUS_STABLE_TAG` (`previousTagName` dans `jreleaser.yml`) :

```bash
git describe --tags --abbrev=0 --match '[0-9]*.[0-9]*.[0-9]*' --exclude '*-*' "${CI_COMMIT_TAG}^"
```

### Hotfixes et ascendance des tags

Les tags de hotfix (ex. `1.0.6` à `1.0.9`) forment une ligne partant de `1.0.5` et ne sont
**pas ancêtres** de `1.1.0` : les mêmes changements ont été reportés sur `master` par
cherry-pick (SHA différents). Conséquences : `git describe` / `git tag --contains` peuvent
surprendre, et le changelog de `1.1.0` (calculé depuis `1.0.5`) relie aussi les correctifs
déjà livrés en hotfix. Vérifier l'équivalence avec `git cherry <tag-master> <tag-hotfix> <base>`.

Deux façons de procéder pour un hotfix :

1. **Recommandée : corriger sur `master`, puis cherry-picker vers la branche de hotfix**
   avec `git cherry-pick -x` (le `-x` ajoute le SHA d'origine au message et rend le lien
   auditable). Un correctif n'existe ainsi jamais sans équivalent sur `master`.
2. **Fusionner la ligne de hotfix dans `master`** (vrai merge) après chaque hotfix :
   l'ascendance est préservée et le calcul du tag précédent devient trivial, au prix de
   conflits à résoudre à chaque merge lorsque `master` s'est éloigné du tag.

Dans les deux cas, ne jamais oublier le report : un correctif absent de `master`
réapparaît comme régression à la release suivante.

### Format des commits et rendu du changelog

Le changelog est rédigé en français (JReleaser n'a pas de traduction intégrée : titres et
catégories sont définis dans `jreleaser.yml`, sans preset). Un commit est classé selon son
type en début de message : `feat` (Nouveautés), `fix` et `hotfix` (Corrections), `perf`,
`refactor`, `style`, `revert` (Évolutions techniques), `test`, `chore`, `build`, `ci`,
`docs`. Le format est tolérant : `feat(X):texte` (sans espace) ou `fix pipeline` (sans
scope) sont classés aussi. Le scope s'affiche en gras (`**FRC-123** : texte`) quand il est
présent.

- Un commit sans type reconnu est affiché quand même, après un séparateur `---`.
- Les commits de merge sont masqués.
- Le bloc « Contributeurs » est désactivé (sa phrase de remerciement est en anglais et
  non configurable).

---

## 2. Publication vers le miroir GitLab (job manuel)

### Via la CI (voie normale)

Sur chaque tag de production `X.Y.Z` (pas sur les `-rc.N`), le job `publish-mirror`
(stage `release`) est proposé en **manuel** une fois `gitlab-release` réussi. Le lancer
depuis le pipeline du tag ajoute un commit « Version X.Y.Z » et le tag sur `mair`.

Variables CI à définir (protégées et masquées, accessibles aux tags protégés) :

| Variable | Rôle |
|----------|------|
| `MIRROR_PUSH_TOKEN` | Token de projet sur `mair`, scope `write_repository`, rôle autorisé à pousser sur `main` |
| `MIRROR_GIT_NAME` / `MIRROR_GIT_EMAIL` | Identité des commits du miroir |

Prérequis : les variables protégées ne sont injectées que sur les tags protégés. Une règle
de tags protégés `*.*.*` (création : Developers + Maintainers) est donc nécessaire ; sans
elle `MIRROR_PUSH_TOKEN` est vide et le job échoue. Le token est créé dans `mair` (Settings
→ Access tokens, nom `ci-publish-mirror-app`) et sa date d'expiration est à surveiller.

Le job ne publie que le tag du pipeline. Un tag déjà publié est ignoré (le job réussit
sans rien faire), ce qui le rend rejouable. Le token n'apparaît pas dans les logs.

### En local (secours)

Même script que la CI : `.infra/scripts/publish-to-gitlab-mirror.sh`, à exécuter depuis un
poste développeur (accès SSH à `git@gitlab.anah.fr:mes-aides-reno/mair.git`), avec
confirmation avant le push. `--yes` supprime la confirmation, `MIRROR_REPO_URL` remplace
l'URL du miroir.

```bash
# Publie tous les tags locaux absents du distant (délta automatique)
.infra/scripts/publish-to-gitlab-mirror.sh

# Publie des tags précis
.infra/scripts/publish-to-gitlab-mirror.sh 1.0.3 1.0.4

# Mode dry-run (prépare les commits sans push, conserve le répertoire de travail)
.infra/scripts/publish-to-gitlab-mirror.sh --dry-run
```

Fonctionnement (append-only, voir en-tête du script pour le détail) :
- 1 tag source = 1 commit "Version X.Y.Z" sur `mair`, avec une date figée sur celle du
  tag d'origine.
- Les fichiers internes sont exclus via `.infra/github-exclude.txt`.
- Aucune réécriture d'historique : uniquement du fast-forward sur `main`, jamais de
  `--force`.

### Republication d'un tag tardif (hotfix)

Le miroir est un historique linéaire dans l'ordre de publication, pas dans l'ordre SemVer.
Si un tag de hotfix (ex. `1.0.10`) est publié **après** `1.1.0` :

- il devient un nouveau commit au-dessus de `main`, dont le contenu est le snapshot du
  hotfix (donc **sans** les évolutions de `1.1.0`) ;
- `main` du miroir revient ainsi à un état plus ancien que `1.1.0`, puis repart de là à la
  publication suivante ;
- la date figée du commit reste celle du tag d'origine : l'historique n'est plus
  chronologique ;
- `1.1.0` reste intact (aucune réécriture) et les tags sont corrects.

C'est le comportement attendu de la logique append-only : ne pas chercher à « réparer »
avec un `--force`. `main` du miroir reflète de nouveau la dernière version à la
publication du tag suivant.

---

## Images de MR et scan de conteneur

- Les images de MR sont taguées `mr-<IID>-<SHA court>` : chaque commit produit une image
  distincte (prévoir une politique de nettoyage dans Nexus).
- `deploy-dev-mr` échoue explicitement si l'image est absente du registre (HTTP 404).
- `container_scanning` est bloquant (`allow_failure: false`, le template GitLab impose
  `true`) et ne remonte que les vulnérabilités `HIGH` et `CRITICAL`.
- Le jar JReleaser téléchargé est vérifié par empreinte SHA-256
  (`JRELEASER_SHA256`, à mettre à jour avec `JRELEASER_VERSION`).

- `package.json` impose `resolutions.sharp` : `next` embarque sa propre version de `sharp`
  et yarn 1 ne range alors qu'une seule libvips, à la racine. Sous Alpine, le build échoue
  avec `libvips-cpp.so … No such file`. À retirer quand `next` et la racine résolvent
  naturellement la même version.

---

## Fichiers de configuration

| Fichier | Description |
|---------|-------------|
| `.infra/.gitlab/.gitlab-ci.yml` | Jobs `gitlab-release` (release interne, auto) et `publish-mirror` (miroir, manuel) |
| `.infra/.gitlab/extends/rules.yml` | Règles `.rules-gitlab-release` et `.rules-publish-mirror` |
| `.infra/jreleaser/jreleaser.yml` | Configuration JReleaser (release GitLab interne) |
| `.infra/scripts/backfill-releases.sh` | Rattrapage local des releases GitLab des tags passés |
| `.infra/scripts/publish-to-gitlab-mirror.sh` | Script de publication vers `mair` (CI et local) |
| `.infra/github-exclude.txt` | Fichiers exclus de la publication vers `mair` (dont `.infra/` et `docs/internal/`, donc cette page) |
