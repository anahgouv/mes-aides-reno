import pRetry from 'p-retry'

// Statuts qui traduisent une indisponibilité passagère du service appelé.
// Les autres réponses (404, 400, 500…) sont rendues telles quelles à l'appelant.
const TRANSIENT_STATUSES = new Set([408, 429, 502, 503, 504])

export class ExternalServiceError extends Error {
  readonly service: string
  readonly status?: number

  constructor(
    service: string,
    message: string,
    options?: ErrorOptions & { status?: number },
  ) {
    super(message, options)
    this.name = 'ExternalServiceError'
    this.service = service
    this.status = options?.status
  }
}

export type FetchWithRetryOptions<T = Response> = {
  /**
   * Lit la réponse (corps compris) à l'intérieur de la tentative. Sans elle,
   * la réponse est rendue telle quelle et son corps reste à lire par l'appelant.
   */
  read?: (response: Response) => Promise<T>
  /** Délai maximal d'une tentative. */
  timeoutMs?: number
  /** Nombre de tentatives supplémentaires après la première. */
  retries?: number
  /** Attente avant la première reprise, doublée à chaque suivante. */
  minTimeout?: number
}

// Le chemin est conservé pour le diagnostic, mais pas la query string :
// elle peut porter des tokens ou des données personnelles.
function describeUrl(url: string) {
  try {
    const { host, pathname } = new URL(url)
    return { host, path: pathname }
  } catch {
    return { host: 'url invalide', path: '' }
  }
}

function logFailure(
  service: string,
  url: string,
  details: Record<string, unknown>,
) {
  console.warn(
    JSON.stringify({
      event: 'external_call_failed',
      service,
      ...describeUrl(url),
      ...details,
    }),
  )
}

/**
 * `fetch` côté serveur avec timeout par tentative et reprise automatique sur
 * les erreurs passagères (timeout, erreur réseau, 408/429/502/503/504).
 *
 * Renvoie la réponse dès qu'elle n'est pas une erreur passagère, y compris une
 * 4xx : c'est à l'appelant de décider quoi en faire. Une fois les tentatives
 * épuisées, lève une `ExternalServiceError`.
 * À réserver aux requêtes idempotentes (GET).
 */
export async function fetchWithRetry<T = Response>(
  service: string,
  url: string,
  init: RequestInit = {},
  {
    timeoutMs = 5000,
    retries = 1,
    minTimeout = 200,
    read,
  }: FetchWithRetryOptions<T> = {},
): Promise<T> {
  // Une URL invalide est une erreur de configuration : inutile de la retenter,
  // et elle ne doit pas passer pour une indisponibilité du service.
  new URL(url)

  const attempt = async (): Promise<T> => {
    const timeout = AbortSignal.timeout(timeoutMs)
    const signal = init.signal
      ? AbortSignal.any([init.signal, timeout])
      : timeout
    const startedAt = Date.now()

    let response: Response
    try {
      response = await fetch(url, { ...init, signal })
    } catch (error) {
      throw new ExternalServiceError(
        service,
        `${service} injoignable ou trop lent`,
        { cause: error },
      )
    }
    if (TRANSIENT_STATUSES.has(response.status)) {
      // Le corps n'est pas lu : on le libère pour ne pas garder la connexion
      await response.body?.cancel().catch(() => {})
      throw new ExternalServiceError(
        service,
        `${service} a répondu ${response.status}`,
        { status: response.status },
      )
    }
    if (!read) return response as T
    // Le timeout couvre aussi la lecture du corps : on lit donc ici, pour que
    // un corps trop lent ou illisible soit retenté comme le reste.
    try {
      return await read(response)
    } catch (error) {
      throw new ExternalServiceError(
        service,
        `${service} : corps de la réponse illisible ou trop lent`,
        { cause: error, status: response.status },
      )
    }
  }

  return pRetry(attempt, {
    retries,
    minTimeout,
    onFailedAttempt: ({ error, attemptNumber, retriesLeft }) => {
      logFailure(service, url, {
        attempt: attemptNumber,
        retriesLeft,
        status: (error as ExternalServiceError).status,
        cause: (error.cause as Error | undefined)?.name ?? 'sans cause',
      })
    },
  })
}
