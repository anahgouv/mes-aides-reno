import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExternalServiceError, fetchWithRetry } from '@/lib/httpClient'

describe('fetchWithRetry', () => {
  const fetchMock = vi.fn()
  const warn = vi.spyOn(console, 'warn')
  const call = () =>
    fetchWithRetry(
      'service test',
      'https://exemple.fr/chemin?token=secret',
      {},
      {
        minTimeout: 0,
      },
    )

  beforeEach(() => {
    fetchMock.mockReset()
    warn.mockReset().mockImplementation(() => {})
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('renvoie la réponse au premier essai', async () => {
    fetchMock.mockResolvedValue(new Response('ok'))
    expect((await call()).status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(warn).not.toHaveBeenCalled()
  })

  it('retente après un timeout puis réussit', async () => {
    fetchMock
      .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
      .mockResolvedValueOnce(new Response('ok'))
    expect((await call()).status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('retente sur une 503', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response('ok'))
    expect((await call()).status).toBe(200)
  })

  it('rend une 404 sans retenter', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 404 }))
    expect((await call()).status).toBe(404)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rend une 500 sans retenter', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 500 }))
    expect((await call()).status).toBe(500)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('lève ExternalServiceError une fois les tentatives épuisées', async () => {
    fetchMock.mockRejectedValue(new DOMException('timeout', 'TimeoutError'))
    await expect(call()).rejects.toBeInstanceOf(ExternalServiceError)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('journalise chaque échec sans la query string', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 502 }))
    await expect(call()).rejects.toMatchObject({ status: 502 })
    expect(warn).toHaveBeenCalledTimes(2)
    const log = String(warn.mock.calls[0][0])
    expect(JSON.parse(log)).toMatchObject({
      event: 'external_call_failed',
      service: 'service test',
      host: 'exemple.fr',
      path: '/chemin',
      status: 502,
    })
    expect(log).not.toContain('secret')
  })

  it('passe un signal de timeout à fetch', async () => {
    fetchMock.mockResolvedValue(new Response('ok'))
    await call()
    const { signal } = fetchMock.mock.calls[0][1]
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal.aborted).toBe(false)
  })

  it('ne journalise ni message ni cause.message', async () => {
    fetchMock.mockRejectedValue(
      new Error('échec sur https://exemple.fr/chemin?token=secret'),
    )
    await expect(call()).rejects.toBeInstanceOf(ExternalServiceError)
    const logs = warn.mock.calls.map((c) => String(c[0])).join('')
    expect(logs).not.toContain('secret')
    expect(logs).not.toContain('échec')
  })

  it('indique « sans cause » quand il n’y en a pas', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 502 }))
    await expect(call()).rejects.toBeInstanceOf(ExternalServiceError)
    expect(JSON.parse(String(warn.mock.calls[0][0])).cause).toBe('sans cause')
  })

  it('retente quand la lecture du corps échoue', async () => {
    fetchMock.mockImplementation(async () => new Response('ok'))
    const read = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'))
      .mockResolvedValueOnce('corps')
    const result = await fetchWithRetry(
      'service test',
      'https://exemple.fr/',
      {},
      { minTimeout: 0, read },
    )
    expect(result).toBe('corps')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('lève ExternalServiceError si le corps reste illisible', async () => {
    fetchMock.mockImplementation(async () => new Response('pas du json'))
    await expect(
      fetchWithRetry(
        'service test',
        'https://exemple.fr/',
        {},
        {
          minTimeout: 0,
          read: (response) => response.json(),
        },
      ),
    ).rejects.toBeInstanceOf(ExternalServiceError)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('ne retente pas une URL invalide', async () => {
    await expect(
      fetchWithRetry('service test', 'undefined/communes/75056'),
    ).rejects.toBeInstanceOf(TypeError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
