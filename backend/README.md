---
title: CampusConnect API
emoji: 🎓
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
---

# CampusConnect FastAPI Backend

Production API for CampusConnect (FastAPI + PostgreSQL/Supabase + bounded pools + singleflight caching).

## Required Environment Variables (Variables & Secrets)

- `ENVIRONMENT=production`
- `DEBUG=false`
- `PORT=7860` (required on Hugging Face Spaces)
- `WEB_CONCURRENCY=2`
- `API_V1_PREFIX=/api/v1`
- `CORS_ALLOW_CREDENTIALS=false`
- `CORS_ORIGINS=["https://campusconnect-kappa-ruddy.vercel.app"]`
- `SUPABASE_URL=<your-supabase-url>`
- `SUPABASE_ANON_KEY=<your-supabase-anon-key>`
- `SUPABASE_DATABASE_URL=<runtime-postgres-pooler-url>`
- `SUPABASE_DIRECTORY_DATABASE_URL=<directory-reader-postgres-pooler-url>`
- `STORAGE_PUBLIC_BASE_URL=<your-supabase-storage-public-url>`
