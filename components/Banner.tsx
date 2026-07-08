'use client'

export default function Banner() {
  return (
    <div className="banner fr-notice fr-notice--warning">
      <div className="fr-container">
        <div className="fr-notice__body">
          <div className="fr-notice__title">
            <span>
              Avertissement{' '}
              <span className="fr-text--light">
                A la suite de plusieurs évolutions du dispositif de financement
                par les certificats d'économie d'énergie (CEE), les informations
                et simulations relatives à cette aide ne sont plus à jour. Dans
                l'attente d'une mise à jour du simulateur, pour plus
                d'informations sur les CEE vous pouvez contacter votre{' '}
                <a
                  href="https://france-renov.gouv.fr/preparer-projet/trouver-conseiller"
                  title="espace conseil France Rénov' - ouvre un nouvel onglet"
                  target="_blank"
                  rel="noopener external"
                  className="fr-notice__link"
                >
                  espace conseil France Rénov'
                </a>{' '}
                ou consulter{' '}
                <a
                  href="https://www.service-public.gouv.fr/particuliers/vosdroits/F35584"
                  title="france-renov.gouv.fr - ouvre un nouvel onglet"
                  target="_blank"
                  rel="noopener external"
                  className="fr-notice__link"
                >
                  france-renov.gouv.fr
                </a>
                . Les professionnels peuvent également consulter{' '}
                <a
                  href="https://www.ecologie.gouv.fr/politiques-publiques/operations-standardisees-deconomies-denergie"
                  title="les fiches d'opération standardisées d'économie d'énergie - ouvre un nouvel onglet"
                  target="_blank"
                  rel="noopener external"
                  className="fr-notice__link"
                >
                  les fiches d'opération standardisées d'économie d'énergie
                </a>
                . Veuillez nous excuser pour la gêne occasionnée.
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
