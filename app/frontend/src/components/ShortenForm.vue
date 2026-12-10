<script setup lang="ts">
import { ref } from 'vue'

import { ApiError, shorten, type ShortLink } from '../lib/api'
import { normalizeUrl } from '../lib/url'

const emit = defineEmits<{ created: [link: ShortLink] }>()

const input = ref('')
const error = ref('')
const busy = ref(false)

async function submit() {
  error.value = ''
  const check = normalizeUrl(input.value)
  if (!check.ok) {
    error.value = check.error
    return
  }
  busy.value = true
  try {
    emit('created', await shorten(check.url))
    input.value = ''
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : 'Something went wrong. Try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form
    class="shorten"
    novalidate
    @submit.prevent="submit"
  >
    <label
      for="url"
      class="label"
    >Long URL</label>
    <div class="shorten-row">
      <input
        id="url"
        v-model="input"
        class="input"
        type="text"
        inputmode="url"
        autocomplete="off"
        spellcheck="false"
        placeholder="https://example.com/a/very/long/path"
        :aria-invalid="error !== ''"
        aria-describedby="url-error"
      >
      <button
        type="submit"
        class="btn btn-primary"
        :disabled="busy"
      >
        {{ busy ? 'Shortening…' : 'Shorten' }}
      </button>
    </div>
    <p
      id="url-error"
      class="field-error"
      role="alert"
    >
      {{ error }}
    </p>
  </form>
</template>
