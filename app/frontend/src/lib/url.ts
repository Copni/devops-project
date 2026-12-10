export type UrlCheck = { ok: true; url: string } | { ok: false; error: string }

/**
 * Validates what the user typed. Adds "https://" when no scheme is given,
 * so "example.com/page" is accepted.
 */
export function normalizeUrl(input: string): UrlCheck {
  const value = input.trim()
  if (value === '') return { ok: false, error: 'Paste a URL to shorten.' }

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value)
  const candidate = hasScheme ? value : `https://${value}`

  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return { ok: false, error: 'This is not a valid URL.' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http and https links can be shortened.' }
  }
  if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
    return { ok: false, error: 'This is not a valid URL.' }
  }
  return { ok: true, url: parsed.href }
}
