import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App.vue'
import { STORAGE_KEY } from './lib/history'

const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function fakeApi(overrides: Record<string, () => Response> = {}) {
  const routes: Record<string, () => Response> = {
    '/health': () => json(200, { status: 'ok', version: 'a838e80d1d7f6d1c3c7e6b9f2a1b0c9d8e7f6a5b' }),
    '/ready': () => json(200, { status: 'ready' }),
    '/api/shorten': () =>
      json(201, {
        code: 'bewZdrF',
        short_url: 'http://sho.rt/bewZdrF',
        target_url: 'https://example.com/page/1',
      }),
    ...overrides,
  }
  return vi.fn<(path: string, init?: RequestInit) => Promise<Response>>((path) => {
    const route = routes[path] ?? (() => json(404))
    return Promise.resolve(route())
  })
}

describe('App', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

  it('shows the service status and version', async () => {
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = mount(App)
    await flushPromises()

    expect(wrapper.find('.footer').text()).toContain('Service ready')
    expect(wrapper.find('.footer').text()).toContain('api a838e80')
  })

  it('reports an unavailable service', async () => {
    vi.stubGlobal('fetch', fakeApi({ '/ready': () => json(503) }))
    const wrapper = mount(App)
    await flushPromises()

    expect(wrapper.find('.footer').text()).toContain('Service unavailable')
  })

  it('shortens a URL, shows the result and stores it', async () => {
    const fetchMock = fakeApi()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(App)
    await flushPromises()

    await wrapper.find('input').setValue('example.com/page/1')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    const body = JSON.parse(String(fetchMock.mock.calls.find((c) => c[0] === '/api/shorten')?.[1]?.body))
    expect(body).toEqual({ url: 'https://example.com/page/1' })
    expect(wrapper.find('.result').text()).toContain('sho.rt/bewZdrF')
    expect(wrapper.findAll('.link-row')).toHaveLength(1)
    expect(localStorage.getItem(STORAGE_KEY)).toContain('bewZdrF')
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('')
  })

  it('validates input before calling the API', async () => {
    const fetchMock = fakeApi()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(App)
    await flushPromises()

    await wrapper.find('input').setValue('ftp://example.com')
    await wrapper.find('form').trigger('submit')

    expect(wrapper.find('.field-error').text()).toContain('Only http and https')
    expect(fetchMock.mock.calls.some((c) => c[0] === '/api/shorten')).toBe(false)
  })

  it('shows API errors', async () => {
    vi.stubGlobal('fetch', fakeApi({ '/api/shorten': () => json(503) }))
    const wrapper = mount(App)
    await flushPromises()

    await wrapper.find('input').setValue('https://example.com')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('.field-error').text()).toContain('unavailable')
    expect(wrapper.find('.result').exists()).toBe(false)
  })

  it('loads click counts for stored links and flags missing ones', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        { code: 'live123', shortUrl: 'http://sho.rt/live123', targetUrl: 'https://a.com/', createdAt: '2026-12-08T10:00:00Z' },
        { code: 'gone123', shortUrl: 'http://sho.rt/gone123', targetUrl: 'https://b.com/', createdAt: '2026-12-08T10:00:00Z' },
      ]),
    )
    vi.stubGlobal(
      'fetch',
      fakeApi({
        '/api/links/live123': () =>
          json(200, { code: 'live123', target_url: 'https://a.com/', clicks: 42, created_at: '2026-12-08T10:00:00Z' }),
      }),
    )
    const wrapper = mount(App)
    await flushPromises()

    const rows = wrapper.findAll('.link-row')
    expect(rows[0]?.text()).toContain('42 clicks')
    expect(rows[1]?.text()).toContain('not found')
  })

  it('removes and clears links', async () => {
    vi.stubGlobal('fetch', fakeApi())
    const wrapper = mount(App)
    await flushPromises()
    for (const url of ['https://a.com', 'https://b.com']) {
      await wrapper.find('input').setValue(url)
      await wrapper.find('form').trigger('submit')
      await flushPromises()
    }
    // the fake API always returns the same code, so the list is deduplicated
    expect(wrapper.findAll('.link-row')).toHaveLength(1)

    await wrapper.find('button[aria-label^="Remove"]').trigger('click')
    expect(wrapper.findAll('.link-row')).toHaveLength(0)
    expect(wrapper.find('.result').exists()).toBe(false)
    expect(wrapper.text()).toContain('kept in this browser only')
  })
})
