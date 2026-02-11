# ZakatBuddy — Deployment Guide

## Dev (Local Development)

```bash
npm run dev
```

Starts the Vite development server with hot module replacement. Changes to source files are reflected instantly in the browser. The terminal will show the local URL (e.g. `http://localhost:5173/`). If that port is in use, Vite automatically tries the next available port.

---

## Production Deployment

```bash
npx vercel --prod
```

Builds the app and deploys it to Vercel's production environment. This runs `vite build` on Vercel's servers, generates optimized static assets, and publishes them to **zakatbuddy.com**. The CLI will output the deployment URL and any aliases (e.g. `www.zakatbuddy.com`) once complete.
