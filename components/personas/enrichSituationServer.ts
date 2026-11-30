import { buildEligilityObject } from '@/app/api/communes/route'
import { extractCleanCodeInsee } from './enrichSituation'
import { ExternalServiceError, fetchWithRetry } from '@/lib/httpClient'

export default function enrichSituationServer(situation) {
  const codeInsee = extractCleanCodeInsee(situation)

  const éligibilité = buildEligilityObject(codeInsee)
  return { ...situation, ...éligibilité }
}

async function fetchCommune(codeCommune: string) {
  const response = await fetchWithRetry(
    'API géo (communes)',
    `${process.env.NEXT_PUBLIC_GEO_API_BASE_URL}/communes/${codeCommune}`,
  )
  // Un code INSEE inconnu donne un 404 au corps non JSON : on le distingue
  // d'une panne de l'API géo, qui ne doit pas passer pour un code invalide.
  if (response.status === 404 || response.status === 400) return null
  if (!response.ok) {
    throw new ExternalServiceError(
      'API géo (communes)',
      `API géo : réponse ${response.status} pour la commune ${codeCommune}`,
      { status: response.status },
    )
  }
  return await response.json()
}

// Côté serveur, on interroge l'API géo directement plutôt que via notre route
// /api/geo : celle-ci passerait par l'URL publique de l'application, que le
// conteneur ne sait pas joindre (sortie par un proxy, pas de retour en épingle
// vers le reverse-proxy). La requête resterait pendue jusqu'au 504.
// L'appel est retenté une fois en cas de lenteur ponctuelle de l'API géo ou du proxy.
export async function getCommuneServer(situation, type) {
  const codeCommune = situation?.[type]?.replace(/["']/g, '')
  if (!codeCommune) return null

  return fetchCommune(codeCommune)
}
