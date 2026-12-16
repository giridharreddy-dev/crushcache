# CrushCache

A FLAMES-style entertainment project with two deployment modes:

- **GitHub Pages (browser-only demo):** Runs all score calculations locally in the browser and labels results as entertainment only.
- **Netlify (full serverless mode):** Serves the static site with HTTP security headers (`netlify.toml`) and persists anonymized submission counters via `netlify/functions/submit-love.js`.

## Project structure

- `index.html` — Application shell, styling, and strict Content Security Policy (`script-src 'self'`).
- `src/flames.js` — Shared FLAMES calculation, name validation, and WhatsApp share URL helper (UMD/CommonJS).
- `src/app.js` — Browser DOM controller using safe `textContent` updates and `noopener,noreferrer` links.
- `netlify/functions/submit-love.js` — Hardened Netlify Function with strict payload validation, CORS allowlist support, hashed Upstash Redis rate limiting, and Airtable persistence.
- `tools/build-pages.mjs` — Generates the browser-only GitHub Pages bundle in `dist-pages/`.
- `tools/check.mjs` — Cross-platform syntax check across all `.js` and `.mjs` files.
- `test/` — `node:test` unit tests for FLAMES logic, serverless function handler, and Pages build output.

## Local verification

Requires Node.js `>=18.0.0` (zero external npm dependencies):

```powershell
npm run check
npm test
npm run build:pages
```

`npm run build:pages` outputs `dist-pages/`. The `.github/workflows/pages.yml` workflow runs `npm run check` and `npm test` before building and deploying `dist-pages/` to GitHub Pages on pushes to `main`.

## Serverless mode (Netlify)

`netlify/functions/submit-love.js` reads configuration from environment variables (see `.env.example` for all supported keys; keep `.env` files out of version control):

- `AIRTABLE_BASE_ID` (required) — Airtable base identifier.
- `AIRTABLE_API_KEY` (required) — Airtable personal access token.
- `TABLE_NAME` (optional, default `LoveTests`) — Target submissions table.
- `STATS_TABLE` (optional, default `Stats`) — Total submissions counter table.
- `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` (optional) — Enables SHA-256 hashed IP cooldown (5s) and duplicate pair throttling (60s) via Upstash REST POST commands.
- `ALLOWED_ORIGINS` (optional) — Comma-separated CORS origin allowlist for cross-origin POST/OPTIONS requests.
