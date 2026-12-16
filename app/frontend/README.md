# Frontend

Single-page interface for the URL shortener: Vue 3, TypeScript, Vite. Built into static files and served by nginx (non-root).

## Features

- Shorten a URL. Input is checked before calling the API; `https://` is added when no scheme is given.
- Copy the short link (Clipboard API, with a fallback for non-secure contexts).
- List of the links created in this browser, with their click counts loaded from `GET /api/links/{code}`. The list is stored in `localStorage` (20 entries at most); links deleted on the server are shown as "not found".
- Service status in the footer, from `/ready`, and the API version (commit SHA) from `/health`.
- Light and dark themes, following the system setting. Works down to 360 px wide.

## Layout

| Path | Role |
|---|---|
| `src/App.vue` | page and state (history, latest link, service status) |
| `src/components/` | `ShortenForm`, `ResultCard`, `LinkList`, `CopyButton`, `StatusFooter` |
| `src/lib/api.ts` | calls to the API, error messages |
| `src/lib/url.ts` | URL validation |
| `src/lib/history.ts` | `localStorage` history |
| `src/lib/format.ts` | relative dates, URL display, short SHA |
| `src/styles.css` | all styles, light and dark themes |
| `nginx/` | nginx configuration and security headers |

## Routing

The frontend serves `/` and `/assets/*`. The same entry point forwards API requests, short links and health checks to FastAPI:

- Docker Compose uses the gateway on port 8080, which also forwards `/metrics`.
- Kind uses the Ingress on port 8088. Prometheus scrapes `/metrics` inside the cluster.

Short links therefore stay at the root (`/abc1234`), and redirects keep working if the frontend is down.

The API calls use relative paths (`/api/shorten`), so the frontend needs no configuration: it talks to whatever host served it.

## nginx

| Path | Response |
|---|---|
| `/` | `index.html`, `Cache-Control: no-cache` |
| `/assets/*` | built files, hashed names, cached for one year (`immutable`) |
| `/healthz` | `200 ok`, for Kubernetes probes |
| anything else | `404` |

Every response carries a strict Content-Security-Policy (`default-src 'self'`, no inline script or style), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` and `Permissions-Policy`.

## Image

| Property | Value |
|---|---|
| Build stage | `node:22.23.5-alpine3.25`, `npm ci` then `npm run build` |
| Runtime stage | `nginxinc/nginx-unprivileged:1.31.7-alpine3.24-slim` |
| User | uid 101, non-root |
| Port | 8080 |
| Size | about 30 MB |

## Development

Requires Node.js 22.12 or later.

```bash
cd app/frontend
npm ci
npm run dev           # http://localhost:5173, API calls proxied to http://localhost:8000
```

Start the API first (`docker compose up db api` from the repository root). Set `API_URL` to proxy to another address.

| Command | Does |
|---|---|
| `npm run lint` | ESLint, fails on any warning |
| `npm run typecheck` | `vue-tsc` |
| `npm test` | Vitest (jsdom) |
| `npm run test:coverage` | Vitest with coverage, fails under 80% of lines |
| `npm run build` | type check and production build into `dist/` |

Tests mock `fetch`, so they need no running API.
