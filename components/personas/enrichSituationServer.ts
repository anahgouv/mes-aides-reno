import { buildEligilityObject } from '@/app/api/communes/route'
import { extractCleanCodeInsee } from './enrichSituation'

export default function enrichSituationServer(situation) {
  const codeInsee = extractCleanCodeInsee(situation)

  const éligibilité = buildEligilityObject(codeInsee)
  return { ...situation, ...éligibilité }
}

export class CommuneServiceError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'CommuneServiceError'
  }
}

const TIMEOUT_MS = 5000
const MAX_ATTEMPTS = 2

async function fetchCommune(codeCommune: string) {
  let response: Response
  try {
    response = await fetch(
      `${process.env.NEXT_PUBLIC_GEO_API_BASE_URL}/communes/${codeCommune}`,
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    )
  } catch (error) {
    throw new CommuneServiceError(
      `API géo injoignable ou trop lente pour la commune ${codeCommune}`,
      { cause: error },
    )
  }
  // Un code INSEE inconnu donne un 404 au corps non JSON : on le distingue
  // d'une panne de l'API géo, qui ne doit pas passer pour un code invalide.
  if (response.status === 404 || response.status === 400) return null
  if (!response.ok) {
    throw new CommuneServiceError(
      `API géo : réponse ${response.status} pour la commune ${codeCommune}`,
    )
  }
  return await response.json()
}

// Côté serveur, on interroge l'API géo directement plutôt que via notre route
// /api/geo : celle-ci passerait par l'URL publique de l'application, que le
// conteneur ne sait pas joindre (sortie par un proxy, pas de retour en épingle
// vers le reverse-proxy). La requête resterait pendue jusqu'au 504.
// On retente une fois en cas de lenteur ponctuelle de l'API géo ou du proxy.
export async function getCommuneServer(situation, type) {
  const codeCommune = situation?.[type]?.replace(/["']/g, '')
  if (!codeCommune) return null

  let lastError: unknown
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await fetchCommune(codeCommune)
    } catch (error) {
      lastError = error
      if (!(error instanceof CommuneServiceError)) throw error
    }
  }
  throw lastError
}
