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
                A la suite de plusieurs évolutions des aides à la rénovation
                énergétique, les simulations relatives à ces aides ne sont plus
                à jour. Pour plus d'informations sur MaPrimeRénov' ou les
                certificats d'économie d'énergie vous pouvez consulter{' '}
                <a
                  href="https://france-renov.gouv.fr"
                  title="france-renov.gouv.fr - ouvre un nouvel onglet"
                  target="_blank"
                  rel="noopener external"
                  className="fr-notice__link"
                >
                  france-renov.gouv.fr
                </a>{' '}
                ou contacter votre{' '}
                <a
                  href="https://france-renov.gouv.fr/preparer-projet/trouver-conseiller"
                  title="espace conseil France Rénov' - ouvre un nouvel onglet"
                  target="_blank"
                  rel="noopener external"
                  className="fr-notice__link"
                >
                  espace conseil France Rénov'
                </a>{' '}
                . Veuillez nous excuser pour la gêne occasionnée.
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
