import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import CopyButton from './CopyButton.vue'

describe('CopyButton', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('copies with the Clipboard API and resets its label', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('isSecureContext', true)

    const wrapper = mount(CopyButton, { props: { text: 'http://sho.rt/abc1234' } })
    await wrapper.trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith('http://sho.rt/abc1234')
    expect(wrapper.text()).toBe('Copied')

    vi.advanceTimersByTime(2000)
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toBe('Copy')
  })

  it('falls back to execCommand outside secure contexts', async () => {
    vi.stubGlobal('navigator', {})
    const execCommand = vi.fn().mockReturnValue(true)
    document.execCommand = execCommand

    const wrapper = mount(CopyButton, { props: { text: 'x' } })
    await wrapper.trigger('click')
    await flushPromises()

    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(wrapper.text()).toBe('Copied')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('reports a failure', async () => {
    vi.stubGlobal('navigator', {})
    document.execCommand = vi.fn().mockReturnValue(false)

    const wrapper = mount(CopyButton, { props: { text: 'x' } })
    await wrapper.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toBe('Copy failed')
  })
})
