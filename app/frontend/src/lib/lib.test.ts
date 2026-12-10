import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, getStats, getStatus, shorten } from './api'
import { displayUrl, shortVersion, timeAgo } from './format'
import {
  addEntry,
  loadHistory,
  MAX_ENTRIES,
  removeEntry,
  saveHistory,
  STORAGE_KEY,
  type HistoryEntry,
} from './history'
import { normalizeUrl } from './url'

const entry = (code: string): HistoryEntry => ({
  code,
  shortUrl: `http://sho.rt/${code}`,
  targetUrl: `https://example.com/${code}`,
  createdAt: '2026-12-08T10:00:00Z',
  clicks: 3,
})

describe('normalizeUrl', () => {
  it('accepts http and https URLs', () => {
    expect(normalizeUrl('https://example.com/a?b=1')).toEqual({
      ok: true,
      url: 'https://example.com/a?b=1',
    })
    expect(normalizeUrl('  http://example.com ')).toEqual({ ok: true, url: 'http://example.com/' })
  })

  it('adds https:// when the scheme is missing', () => {
    expect(normalizeUrl('example.com/page')).toEqual({ ok: true, url: 'https://example.com/page' })
  })

  it('rejects empty input, other schemes and bare words', () => {
    expect(normalizeUrl('   ').ok).toBe(false)
    expect(normalizeUrl('ftp://example.com').ok).toBe(false)
    expect(normalizeUrl('javascript:alert(1)').ok).toBe(false)
    expect(normalizeUrl('hello').ok).toBe(false)
    expect(normalizeUrl('http://exa mple.com').ok).toBe(false)
  })
})

describe('history', () => {
  it('adds newest first without duplicates and caps the size', () => {
    let list: HistoryEntry[] = []
    for (let i = 0; i < MAX_ENTRIES + 5; i++) list = addEntry(list, entry(`c${i}`))
    expect(list).toHaveLength(MAX_ENTRIES)
    expect(list[0]?.code).toBe(`c${MAX_ENTRIES + 4}`)

    list = addEntry(list, entry('c10'))
    expect(list.filter((e) => e.code === 'c10')).toHaveLength(1)
    expect(list[0]?.code).toBe('c10')
  })

  it('removes an entry', () => {
    expect(removeEntry([entry('a'), entry('b')], 'a').map((e) => e.code)).toEqual(['b'])
  })

  it('round-trips through storage without the click counts', () => {
    saveHistory([entry('a')], localStorage)
    expect(localStorage.getItem(STORAGE_KEY)).not.toContain('clicks')
    expect(loadHistory(localStorage)).toEqual([{ ...entry('a'), clicks: null, missing: false }])
  })

  it('ignores corrupted storage', () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    expect(loadHistory(localStorage)).toEqual([])
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ code: 1 }, entry('ok')]))
    expect(loadHistory(localStorage).map((e) => e.code)).toEqual(['ok'])
  })
})

describe('format', () => {
  const now = new Date('2026-12-08T12:00:00Z')

  it('formats relative times', () => {
    expect(timeAgo('2026-12-08T11:59:50Z', now)).toBe('just now')
    expect(timeAgo('2026-12-08T11:55:00Z', now)).toBe('5 minutes ago')
    expect(timeAgo('2026-12-07T12:00:00Z', now)).toBe('yesterday')
  })

  it('strips the scheme for display', () => {
    expect(displayUrl('https://example.com/a/')).toBe('example.com/a')
  })

  it('shortens commit SHAs only', () => {
    expect(shortVersion('a838e80d1d7f6d1c3c7e6b9f2a1b0c9d8e7f6a5b')).toBe('a838e80')
    expect(shortVersion('dev')).toBe('dev')
  })
})

describe('api', () => {
  afterEach(() => vi.unstubAllGlobals())

  const respond = (status: number, body: unknown = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

  it('posts the URL and returns the short link', async () => {
    const link = { code: 'abc1234', short_url: 'http://sho.rt/abc1234', target_url: 'https://e.com/' }
    const fetchMock = vi.fn().mockResolvedValue(respond(201, link))
    vi.stubGlobal('fetch', fetchMock)

    await expect(shorten('https://e.com/')).resolves.toEqual(link)
    expect(fetchMock).toHaveBeenCalledWith('/api/shorten', expect.objectContaining({ method: 'POST' }))
  })

  it('maps errors to readable messages', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(422)))
    await expect(shorten('x')).rejects.toMatchObject({ status: 422 })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(503)))
    await expect(shorten('x')).rejects.toBeInstanceOf(ApiError)

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')))
    await expect(shorten('x')).rejects.toMatchObject({ status: 0 })
  })

  it('returns null stats for unknown codes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(404)))
    await expect(getStats('nope1234')).resolves.toBeNull()
  })

  it('reports readiness and version', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string) =>
        Promise.resolve(path === '/health' ? respond(200, { version: 'abc' }) : respond(503)),
      ),
    )
    await expect(getStatus()).resolves.toEqual({ ready: false, version: 'abc' })
  })
})
