<script setup lang="ts">
import type { HistoryEntry } from '../lib/history'
import { displayUrl } from '../lib/format'
import CopyButton from './CopyButton.vue'

defineProps<{ link: HistoryEntry }>()
</script>

<template>
  <section
    class="result"
    aria-label="New short link"
  >
    <div class="result-main">
      <a
        class="result-url mono"
        :href="link.shortUrl"
        target="_blank"
        rel="noopener"
      >
        {{ displayUrl(link.shortUrl) }}
      </a>
      <CopyButton :text="link.shortUrl" />
    </div>
    <p
      class="result-target muted"
      :title="link.targetUrl"
    >
      → {{ displayUrl(link.targetUrl) }}
    </p>
  </section>
</template>
