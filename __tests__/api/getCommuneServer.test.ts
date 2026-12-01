import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCommuneServer } from '@/components/personas/enrichSituationServer'
import { ExternalServiceError } from '@/lib/httpClient'

// Évite de charger les CSV (non gérés par vitest) importés par la route communes
vi.mock('@/app/api/communes/route', () => ({ buildEligilityObject: vi.fn() }))

const commune = {
  codeRegion: '11',
  codeDepartement: '75',
  codeEpci: '200054781',
}
const ok = () => new Response(JSON.stringify(commune), { status: 200 })

describe('getCommuneServer', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  const call = () => getCommuneServer({ c: "'75056'" }, 'c')

  it('retente après un timeout', async () => {
    fetchMock
      .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
      .mockResolvedValueOnce(ok())
    expect(await call()).toEqual(commune)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('lève ExternalServiceError si tous les essais échouent', async () => {
    fetchMock.mockRejectedValue(new DOMException('timeout', 'TimeoutError'))
    await expect(call()).rejects.toBeInstanceOf(ExternalServiceError)
    // 1 tentative + 3 reprises
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('retente sur une 5xx', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(ok())
    expect(await call()).toEqual(commune)
  })

  it('renvoie null sans retry pour un code inconnu', async () => {
    fetchMock.mockResolvedValue(new Response('Not found', { status: 404 }))
    expect(await call()).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('renvoie null pour un 400', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 400 }))
    expect(await call()).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('lève ExternalServiceError sur une 500 sans retenter', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 500 }))
    await expect(call()).rejects.toBeInstanceOf(ExternalServiceError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retente quand le corps JSON est invalide', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('<html>proxy</html>'))
      .mockResolvedValueOnce(ok())
    expect(await call()).toEqual(commune)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
