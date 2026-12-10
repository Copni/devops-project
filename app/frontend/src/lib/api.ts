export interface ShortLink {
  code: string
  short_url: string
  target_url: string
}

export interface LinkStats {
  code: string
  target_url: string
  clicks: number
  created_at: string
}

export interface ServiceStatus {
  ready: boolean
  version: string | null
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function shorten(url: string): Promise<ShortLink> {
  let response: Response
  try {
    response = await fetch('/api/shorten', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    })
  } catch {
    throw new ApiError('The service cannot be reached. Try again in a moment.', 0)
  }
  if (response.status === 422) {
    throw new ApiError('The service rejected this URL. Use a full http or https address.', 422)
  }
  if (!response.ok) {
    throw new ApiError('The service is unavailable. Try again in a moment.', response.status)
  }
  return (await response.json()) as ShortLink
}

/** Returns null when the code does not exist (anymore). */
export async function getStats(code: string): Promise<LinkStats | null> {
  const response = await fetch(`/api/links/${encodeURIComponent(code)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new ApiError('Could not load link statistics.', response.status)
  return (await response.json()) as LinkStats
}

export async function getStatus(): Promise<ServiceStatus> {
  const [health, ready] = await Promise.allSettled([fetch('/health'), fetch('/ready')])
  let version: string | null = null
  if (health.status === 'fulfilled' && health.value.ok) {
    const body = (await health.value.json()) as { version?: string }
    version = body.version ?? null
  }
  return {
    ready: ready.status === 'fulfilled' && ready.value.ok,
    version,
  }
}
