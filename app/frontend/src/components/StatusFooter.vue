<script setup lang="ts">
import type { ServiceStatus } from '../lib/api'
import { shortVersion } from '../lib/format'

defineProps<{ status: ServiceStatus | null }>()
</script>

<template>
  <footer class="footer muted">
    <span class="status">
      <span
        class="dot"
        :class="status === null ? 'dot-unknown' : status.ready ? 'dot-ok' : 'dot-down'"
        aria-hidden="true"
      />
      <template v-if="status === null">Checking service…</template>
      <template v-else-if="status.ready">Service ready</template>
      <template v-else>Service unavailable</template>
    </span>
    <span
      v-if="status?.version"
      class="mono"
    >api {{ shortVersion(status.version) }}</span>
  </footer>
</template>
