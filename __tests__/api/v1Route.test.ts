import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ExternalServiceError } from '@/lib/httpClient'

const getCommuneServer = vi.fn()

// La route importe le moteur, les règles et des CSV que vitest ne charge pas :
// seul le traitement des erreurs de commune est exercé ici.
vi.mock('@/app/règles/rules', () => ({ default: {} }))
vi.mock('publicodes', () => ({
  default: class {},
  formatValue: vi.fn(),
}))
vi.mock('@/components/ampleur/useAides', () => ({ useAides: vi.fn() }))
vi.mock('@/components/publicodes/situationUtils', () => ({
  decodeDottedName: (name: string) => name,
  getSituation: () => ({}),
}))
vi.mock('@/components/personas/enrichSituationServer', async () => {
  const { ExternalServiceError } = await import('@/lib/httpClient')
  return {
    default: (situation) => situation,
    ExternalServiceError,
    getCommuneServer: (...args) => getCommuneServer(...args),
  }
})

const { POST } = await import('@/app/api/v1/route')

const post = (body: object) =>
  POST({
    nextUrl: new URL('https://exemple.fr/api/v1?fields=eligibilite'),
    headers: new Headers(),
    json: async () => body,
  } as any)

describe('POST /api/v1 — commune', () => {
  beforeEach(() => {
    getCommuneServer.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    delete process.env.NEXT_PUBLIC_MATOMO_URL
  })

  it('renvoie un 503 avec Retry-After quand un service externe est indisponible', async () => {
    getCommuneServer.mockRejectedValue(
      new ExternalServiceError('API géo (communes)', 'trop lente'),
    )
    const response = await post({ 'logement . commune': "'75056'" })
    expect(response.status).toBe(503)
    expect(response.headers.get('Retry-After')).toBe('2')
    expect((await response.json()).error).not.toContain('trop lente')
  })

  it("garde le message « n'existe pas » pour un code INSEE inconnu", async () => {
    getCommuneServer.mockResolvedValue(null)
    const response = await post({ 'logement . commune': "'99999'" })
    expect(response.status).toBe(500)
    expect((await response.json()).error).toContain("n'existe pas")
  })

  it('résout les communes ménage et logement en parallèle', async () => {
    const started: string[] = []
    getCommuneServer.mockImplementation(async (_s, type) => {
      started.push(type)
      await new Promise((r) => setTimeout(r, 10))
      return { codeRegion: '11', codeDepartement: '75', codeEpci: '1' }
    })
    await post({
      'ménage . commune': "'75056'",
      'logement . commune': "'75056'",
    })
    expect(started).toEqual(['ménage . commune', 'logement . commune'])
  })
})
