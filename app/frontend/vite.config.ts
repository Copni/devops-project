import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

// In development, API calls are forwarded to the backend (docker compose or uvicorn).
const apiUrl = process.env.API_URL ?? 'http://localhost:8000'

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api': apiUrl,
      '/health': apiUrl,
      '/ready': apiUrl,
    },
  },
  build: {
    target: 'es2022',
  },
  test: {
    environment: 'jsdom',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,vue}'],
      exclude: ['src/main.ts', 'src/**/*.test.ts'],
      reporter: ['text', 'cobertura'],
      thresholds: { lines: 80 },
    },
  },
})
