# FlowPilot AI — Deployment Guide

## Frontend (Vercel)
- Root directory: `apps/web`
- Build command: `npm run build`
- Output directory: `dist`
- SPA fallback configured in `apps/web/vercel.json`
- Required env: `VITE_API_BASE_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`

## Backend Services (Railway)
Deploy independent services using their respective Dockerfiles:
- `flowpilot-api`: `services/api/Dockerfile`
- `flowpilot-worker`: `services/worker/Dockerfile`
- `flowpilot-ai`: `services/ai/Dockerfile`
- `flowpilot-browser-worker`: `services/browser-worker/Dockerfile`
- `flowpilot-redis`: Redis 7 with AOF persistence and `maxmemory-policy noeviction`

## Databases
- **TiDB Cloud**: Set `TIDB_HOST`, `TIDB_PORT=4000`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE`, `TIDB_SSL=true`. Run `npm run db:migrate`.
- **MongoDB Atlas**: Set `MONGODB_URI` and `MONGODB_DATABASE` with restricted IP allowlist.
