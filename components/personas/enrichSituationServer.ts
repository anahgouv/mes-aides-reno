import { buildEligilityObject } from '@/app/api/communes/route'
import { extractCleanCodeInsee } from './enrichSituation'

export default function enrichSituationServer(situation) {
  const codeInsee = extractCleanCodeInsee(situation)

  const éligibilité = buildEligilityObject(codeInsee)
  return { ...situation, ...éligibilité }
}

// Côté serveur, on interroge l'API géo directement plutôt que via notre route
// /api/geo : celle-ci passerait par l'URL publique de l'application, que le
// conteneur ne sait pas joindre (sortie par un proxy, pas de retour en épingle
// vers le reverse-proxy). La requête resterait pendue jusqu'au 504.
export async function getCommuneServer(situation, type) {
  const codeCommune = situation?.[type]?.replace(/["']/g, '')
  if (!codeCommune) return null

  const response = await fetch(
    `${process.env.NEXT_PUBLIC_GEO_API_BASE_URL}/communes/${codeCommune}`,
    { signal: AbortSignal.timeout(5000) },
  )
  // Un code INSEE inconnu donne un 404 au corps non JSON : sans ce garde-fou,
  // le parsing échoue et masque le message d'erreur prévu par l'appelant.
  if (!response.ok) return null

  return await response.json()
}
