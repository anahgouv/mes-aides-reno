import { buildEligilityObject } from '@/app/api/communes/route'
import { extractCleanCodeInsee } from './enrichSituation'
import { ExternalServiceError, fetchWithRetry } from '@/lib/httpClient'

export default function enrichSituationServer(situation) {
  const codeInsee = extractCleanCodeInsee(situation)

  const éligibilité = buildEligilityObject(codeInsee)
  return { ...situation, ...éligibilité }
}

async function fetchCommune(codeCommune: string) {
  const service = 'API géo (communes)'
  const { status, commune } = await fetchWithRetry(
    service,
    `${process.env.NEXT_PUBLIC_GEO_API_BASE_URL}/communes/${codeCommune}`,
    {},
    {
      timeoutMs: 5000,
      retries: 3,
      read: async (response) => {
        if (!response.ok) {
          await response.body?.cancel().catch(() => {})
          return { status: response.status, commune: null }
        }
        return { status: response.status, commune: await response.json() }
      },
    },
  )
  if (commune) return commune
  // Un code INSEE inconnu donne un 404 au corps non JSON : on le distingue
  // d'une panne de l'API géo, qui ne doit pas passer pour un code invalide.
  if (status === 404 || status === 400) return null
  throw new ExternalServiceError(
    service,
    `API géo : réponse ${status} pour la commune ${codeCommune}`,
    { status },
  )
}

// Côté serveur, on interroge l'API géo directement plutôt que via notre route
// /api/geo : celle-ci passerait par l'URL publique de l'application, que le
// conteneur ne sait pas joindre (sortie par un proxy, pas de retour en épingle
// vers le reverse-proxy). La requête resterait pendue jusqu'au 504.
// L'appel est retenté jusqu'à 3 fois (5 s par tentative) en cas de lenteur ponctuelle de l'API géo ou du proxy.
export async function getCommuneServer(situation, type) {
  const codeCommune = situation?.[type]?.replace(/["']/g, '')
  if (!codeCommune) return null

  return fetchCommune(codeCommune)
}
