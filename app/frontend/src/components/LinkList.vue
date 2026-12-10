<script setup lang="ts">
import type { HistoryEntry } from '../lib/history'
import { displayUrl, timeAgo } from '../lib/format'
import CopyButton from './CopyButton.vue'

defineProps<{ entries: HistoryEntry[]; loading: boolean }>()
const emit = defineEmits<{ refresh: []; remove: [code: string]; clear: [] }>()
</script>

<template>
  <section
    class="links"
    aria-labelledby="links-title"
  >
    <header class="links-header">
      <h2 id="links-title">
        Your links
      </h2>
      <div
        v-if="entries.length"
        class="links-actions"
      >
        <button
          type="button"
          class="btn btn-quiet"
          :disabled="loading"
          @click="emit('refresh')"
        >
          {{ loading ? 'Refreshing…' : 'Refresh' }}
        </button>
        <button
          type="button"
          class="btn btn-quiet"
          @click="emit('clear')"
        >
          Clear
        </button>
      </div>
    </header>

    <p
      v-if="!entries.length"
      class="empty muted"
    >
      Links you shorten appear here. They are kept in this browser only.
    </p>

    <ul
      v-else
      class="link-list"
    >
      <li
        v-for="entry in entries"
        :key="entry.code"
        class="link-row"
        :class="{ missing: entry.missing }"
      >
        <div class="link-text">
          <a
            class="mono"
            :href="entry.shortUrl"
            target="_blank"
            rel="noopener"
          >/{{ entry.code }}</a>
          <span
            class="link-target muted"
            :title="entry.targetUrl"
          >{{ displayUrl(entry.targetUrl) }}</span>
        </div>
        <span class="link-meta muted">
          <template v-if="entry.missing">not found</template>
          <template v-else>
            <span class="clicks">{{ entry.clicks ?? '–' }}</span>
            {{ entry.clicks === 1 ? 'click' : 'clicks' }} · {{ timeAgo(entry.createdAt) }}
          </template>
        </span>
        <div class="link-buttons">
          <CopyButton
            :text="entry.shortUrl"
            variant="quiet"
          />
          <button
            type="button"
            class="btn btn-quiet"
            :aria-label="`Remove /${entry.code} from the list`"
            @click="emit('remove', entry.code)"
          >
            Remove
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>
