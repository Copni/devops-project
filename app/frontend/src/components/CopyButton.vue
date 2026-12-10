<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

import { copyText } from '../lib/clipboard'

const props = withDefaults(defineProps<{ text: string; variant?: 'default' | 'quiet' }>(), {
  variant: 'default',
})

const state = ref<'idle' | 'copied' | 'failed'>('idle')
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  state.value = (await copyText(props.text)) ? 'copied' : 'failed'
  clearTimeout(timer)
  timer = setTimeout(() => (state.value = 'idle'), 1600)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <button
    type="button"
    class="btn"
    :class="variant === 'quiet' ? 'btn-quiet' : 'btn-secondary'"
    :aria-label="`Copy ${text}`"
    @click="copy"
  >
    <span aria-live="polite">{{
      state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy'
    }}</span>
  </button>
</template>
