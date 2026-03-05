# data/

Fichiers téléchargés automatiquement par `yarn prebuild` depuis [data.gouv.fr](https://www.data.gouv.fr).

| Fichier                      | Source                             | Usage                     |
|------------------------------|------------------------------------|---------------------------|
| `ort.csv`                    | Communes couvertes par des ORT     | Éligibilité taxe foncière |
| `coeur-de-ville.csv`         | Programme Action Cœur de Ville     | Éligibilité taxe foncière |
| `rnc-data-gouv-with-qpv.csv` | Registre National des Copropriétés | Recherche de copropriétés |

Le dossier `copro_tiles/` est généré à partir du CSV RNC par `lib/build-copro-tiles.mjs`.

Ces fichiers sont ignorés par git (cf. `.gitignore`).
