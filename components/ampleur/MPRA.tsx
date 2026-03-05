import rules from '@/app/règles/rules'
import DPEScenario from '@/components/mpra/DPEScenario'
import Link from 'next/link'
import { encodeSituation } from '../publicodes/situationUtils'
import { Card } from '../UI'
import Value from '../Value'
import AideAmpleur from './AideAmpleur'
import { BlocEtMaintenant } from '../Eligibility'
import useIsMobile from '../useIsMobile'

export default function MPRA({
  isEligible,
  setSearchParams,
  answeredQuestions,
  engine,
  situation,
  expanded,
}) {
  const isMobile = useIsMobile()
  const dottedName = 'MPR . accompagnée'
  const isTMO =
    engine.setSituation(situation).evaluate('ménage . revenu . classe')
      .nodeValue == 'très modeste'

  return (
    <>
      <AideAmpleur
        {...{
          isEligible,
          engine,
          dottedName,
          setSearchParams,
          situation,
          answeredQuestions,
          expanded,
          calculette: (
            <>
              <DPEScenario
                {...{
                  rules,
                  engine,
                  situation,
                  setSearchParams,
                  answeredQuestions,
                  isMobile,
                }}
              />
              {!isTMO && (
                <div className="fr-alert fr-alert--info fr-my-10v">
                  <div className="fr-alert__title">
                    Un rendez-vous obligatoire avec un conseiller France Rénov'
                  </div>
                  <p>
                    Dès le début de votre projet, vous devez{' '}
                    <a href="https://france-renov.gouv.fr/preparer-projet/trouver-conseiller">
                      prendre rendez-vous avec un conseiller France Rénov’
                    </a>. Ce premier échange permet de faire le point sur votre
                    situation et de discuter des travaux possibles. Le
                    conseiller vous donnera une liste des Accompagnateurs Rénov’
                    présents sur votre territoire, pour la suite de votre
                    projet. Ce rendez-vous personnalisé et gratuit est
                    obligatoire pour pouvoir déposer votre demande d’aide.
                  </p>
                </div>
              )}
            </>
          ),
        }}
      >
        <Card
          css={`
            background: #f4efff;
            padding: calc(0.5rem + 1vw);
            h3 {
              margin: 0 0 0.5rem 0;
            }
          `}
        >
          <h3>
            <span aria-hidden="true">🔎</span> Un audit énergétique nécessaire
            pour MaPrimeRénov'
          </h3>
          <p>
            Obligatoire, avec une aide partielle pour le financer, cet audit est
            essentiel pour définir un projet adapté et maximiser vos aides.
          </p>
          <p>
            <strong>Coût moyen</strong> : Entre <strong>700 €</strong> et{' '}
            <strong>1 500 €</strong> (selon votre situation).
          </p>
          <p
            css={`
              margin-bottom: 1rem;
            `}
          >
            <strong>Aides disponibles</strong> : Une prise en charge de{' '}
            <Value
              {...{
                engine,
                situation,
                dottedName: 'MPR . accompagnée . prise en charge MAR . montant',
              }}
            />
            .
          </p>
          <Link
            className="fr-btn fr-btn--secondary fr-icon-arrow-right-line fr-btn--icon-right"
            href={setSearchParams(
              {
                ...encodeSituation(
                  {
                    ...situation,
                    ['details']: 'MPR.accompagnée.prise en charge MAR',
                  },
                  false,
                  answeredQuestions,
                ),
              },
              'url',
              true,
            )}
          >
            En savoir plus sur l'aide
          </Link>
        </Card>
      </AideAmpleur>
      {isEligible !== false && (
        <BlocEtMaintenant
          title={<>Psst ! Votre projet mérite un vrai coup de pouce</>}
          setSearchParams={setSearchParams}
          withCTA
        >
          <p className="fr-callout__text">
            Le service public vous accompagne : parlez à un conseiller France
            Rénov'.
          </p>
        </BlocEtMaintenant>
      )}
    </>
  )
}
