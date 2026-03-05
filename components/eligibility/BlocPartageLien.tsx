import { useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { push } from '@socialgouv/matomo-next'
import Button from '@codegouvfr/react-dsfr/Button'

export function BlocPartageLien({ children, title }) {
  const [copied, setCopied] = useState(false)
  const pathname = usePathname(),
    searchParams = useSearchParams()

  const baseUrl = process.env.NEXT_PUBLIC_APP_BASE_URL
  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(
        `${baseUrl}${pathname}?${searchParams.toString()}`,
      )
      setCopied(true)
    } catch (error) {
      console.error('Failed to copy:', error)
    }
  }
  return (
    <div className="fr-callout fr-callout--blue-cumulus fr-mt-5v">
      <h3 className="fr-callout__title fr-h5">
        <span
          className="fr-icon-lightbulb-line fr-mr-2v"
          aria-hidden="true"
        ></span>
        {title}
      </h3>
      {children}
      <div className="fr-grid-row fr-grid-row--gutters">
        <div className="fr-col-12 fr-col-md-6">
          <Button
            priority="secondary"
            title="Cliquez pour partager le lien"
            onClick={(e) => {
              e.preventDefault()
              push(['trackEvent', 'Simulateur Principal', 'Partage', 'Clic'])
              copyToClipboard()
            }}
          >
            Copier le lien{' '}
            <span
              className="fr-icon-send-plane-line fr-ml-2v"
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>
      {copied && (
        <div className="fr-alert fr-alert--success fr-mt-3v">
          <p>
            Le lien de la simulation a bien été copié dans le presse-papier.
          </p>
          <button
            title="Masquer le message"
            onClick={() => setCopied(false)}
            type="button"
            className="fr-btn--close fr-btn fr-mt-0"
          >
            Masquer le message
          </button>
        </div>
      )}
    </div>
  )
}
