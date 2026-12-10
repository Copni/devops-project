<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'

import LinkList from './components/LinkList.vue'
import ResultCard from './components/ResultCard.vue'
import ShortenForm from './components/ShortenForm.vue'
import StatusFooter from './components/StatusFooter.vue'
import { getStats, getStatus, type ServiceStatus, type ShortLink } from './lib/api'
import {
  addEntry,
  loadHistory,
  removeEntry,
  saveHistory,
  type HistoryEntry,
} from './lib/history'

const history = ref<HistoryEntry[]>(loadHistory())
const latest = ref<HistoryEntry | null>(null)
const status = ref<ServiceStatus | null>(null)
const refreshing = ref(false)

watch(history, (entries) => saveHistory(entries), { deep: true })

function onCreated(link: ShortLink) {
  const entry: HistoryEntry = {
    code: link.code,
    shortUrl: link.short_url,
    targetUrl: link.target_url,
    createdAt: new Date().toISOString(),
    clicks: 0,
  }
  latest.value = entry
  history.value = addEntry(history.value, entry)
}

function onRemove(code: string) {
  history.value = removeEntry(history.value, code)
  if (latest.value?.code === code) latest.value = null
}

function onClear() {
  history.value = []
  latest.value = null
}

async function refreshStats() {
  refreshing.value = true
  const results = await Promise.allSettled(history.value.map((e) => getStats(e.code)))
  history.value = history.value.map((entry, i) => {
    const result = results[i]
    if (result?.status !== 'fulfilled') return entry // network error: keep what we had
    if (result.value === null) return { ...entry, clicks: null, missing: true }
    return {
      ...entry,
      clicks: result.value.clicks,
      createdAt: result.value.created_at,
      missing: false,
    }
  })
  refreshing.value = false
}

onMounted(async () => {
  status.value = await getStatus()
  if (history.value.length) await refreshStats()
})
</script>

<template>
  <div class="page">
    <header class="top">
      <span class="brand mono">shortener</span>
    </header>

    <main>
      <h1>Shorten a link</h1>
      <p class="lead muted">
        Paste a long URL to get a short one. Every click on it is counted.
      </p>

      <ShortenForm @created="onCreated" />
      <ResultCard
        v-if="latest"
        :link="latest"
      />

      <LinkList
        :entries="history"
        :loading="refreshing"
        @refresh="refreshStats"
        @remove="onRemove"
        @clear="onClear"
      />
    </main>

    <StatusFooter :status="status" />
  </div>
</template>
