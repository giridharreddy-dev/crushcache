# CrushCache — Project Structure & Netlify Deployment Guide

> Detailed module layout, GitHub Pages bundling, Netlify security configuration, and environment variables moved from `README.md`.

## Project Structure

- `index.html` — Application UI and strict `<meta>` Content Security Policy (`script-src 'self'`).
- `src/flames.js` — Core FLAMES score logic, name validation, and safe WhatsApp share URL builder (UMD/CommonJS).
- `src/app.js` — Browser DOM controller using safe `textContent` updates and `noopener,noreferrer` links.
- `netlify/functions/submit-love.js` — Hardened Netlify Function with strict payload validation, CORS origin allowlisting, SHA-256 IP/pair rate limiting via Upstash Redis, and Airtable persistence.
- `tools/build-pages.mjs` — Outputs the browser-only GitHub Pages bundle under `dist-pages/`.
- `tools/check.mjs` — Syntax check across all `.js` and `.mjs` files.
- `test/` — `node:test` suites covering FLAMES core, serverless handler, and static Pages build.

## Serverless Mode (Netlify)

Copy `.env.example` to `.env` for local serverless testing (do not commit `.env`). Supported environment variables in `netlify/functions/submit-love.js`:

| Variable | Required | Purpose |
|---|---|---|
| `AIRTABLE_BASE_ID` | Yes | Target Airtable base identifier |
| `AIRTABLE_API_KEY` | Yes | Airtable personal access token |
| `TABLE_NAME` | No (default `LoveTests`) | Submissions table name |
| `STATS_TABLE` | No (default `Stats`) | Total submissions counter table |
| `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` | No | Enables SHA-256 hashed IP (5s) & pair (60s) throttling |
| `ALLOWED_ORIGINS` | No | Comma-separated CORS origin allowlist |

On pushes to `main`, `.github/workflows/pages.yml` runs syntax checks and tests before publishing `dist-pages/` to GitHub Pages.
