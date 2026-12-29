# FlowPilot AI — Deployment Guide

## Frontend (Vercel)
- Root directory: `apps/web`
- Build command: `npm run build`
- Output directory: `dist`
- SPA fallback configured in `apps/web/vercel.json`
- Required env: `VITE_API_BASE_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`

## Backend Services (Render / Railway)
Deploy independent services using their respective Dockerfiles:
- `flowpilot-api`: `services/api/Dockerfile`
- `flowpilot-worker`: `services/worker/Dockerfile`
- `flowpilot-ai`: `services/ai/Dockerfile`
- `flowpilot-browser-worker`: `services/browser-worker/Dockerfile`
- `flowpilot-redis`: Redis 7 with AOF persistence and `maxmemory-policy noeviction`

### Important Render Configuration Notes
- Set `WORKER_URL=https://<your-worker-service>.onrender.com` on `flowpilot-api` so the API automatically wakes a sleeping Render worker Web Service whenever runs are queued or approvals are resolved (and so Studio node testing can reach `/internal/v1/nodes/test`).
- Note for free Render Web Services: services spin down after 15 minutes without inbound HTTP requests. For autonomous `trigger.schedule` workflows to fire on time when the UI is idle, keep `flowpilot-worker` awake with an external HTTP health ping (`GET https://<your-worker-service>.onrender.com/health` every 5–10 minutes) or upgrade the worker service tier.

## Databases
- **TiDB Cloud**: Set `TIDB_HOST`, `TIDB_PORT=4000`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE`, `TIDB_SSL=true`. Run `npm run db:migrate`.
- **MongoDB Atlas**: Set `MONGODB_URI` and `MONGODB_DATABASE` with restricted IP allowlist.
