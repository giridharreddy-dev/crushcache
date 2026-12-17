# CrushCache

A FLAMES-inspired web app supporting a **browser-only GitHub Pages edition** and an **optional Netlify serverless mode**.

- **GitHub Pages (browser-only):** Runs locally in your browser without collecting submissions (entertainment only).
- **Netlify (serverless mode):** Serves with `netlify.toml` security headers and records anonymized counts via `netlify/functions/submit-love.js`.

## Local Verification (`Node.js >= 18`, zero npm dependencies)

```powershell
npm run check
npm test
npm run build:pages
```

## Documentation

See [Project Structure & Netlify Deployment Guide](docs/DEPLOYMENT.md) for the module map, environment variables (`AIRTABLE_*`, `UPSTASH_REDIS_*`, `ALLOWED_ORIGINS`), and CI/Pages workflow details.
