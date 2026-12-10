export interface HistoryEntry {
  code: string
  shortUrl: string
  targetUrl: string
  createdAt: string
  clicks: number | null // null until loaded from the API
  missing?: boolean // the code no longer exists on the server
}

export const STORAGE_KEY = 'shortener.history.v1'
export const MAX_ENTRIES = 20

function isEntry(value: unknown): value is HistoryEntry {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.code === 'string' &&
    typeof v.shortUrl === 'string' &&
    typeof v.targetUrl === 'string' &&
    typeof v.createdAt === 'string'
  )
}

export function loadHistory(storage: Storage = localStorage): HistoryEntry[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isEntry).map((e) => ({ ...e, clicks: null, missing: false }))
  } catch {
    return []
  }
}

export function saveHistory(entries: HistoryEntry[], storage: Storage = localStorage): void {
  const stored = entries.map(({ code, shortUrl, targetUrl, createdAt }) => ({
    code,
    shortUrl,
    targetUrl,
    createdAt,
  }))
  storage.setItem(STORAGE_KEY, JSON.stringify(stored))
}

/** Newest first, no duplicate codes, at most MAX_ENTRIES. */
export function addEntry(entries: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  return [entry, ...entries.filter((e) => e.code !== entry.code)].slice(0, MAX_ENTRIES)
}

export function removeEntry(entries: HistoryEntry[], code: string): HistoryEntry[] {
  return entries.filter((e) => e.code !== code)
}
