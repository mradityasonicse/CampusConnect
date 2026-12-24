# Always-On Free Deployment (Oracle Cloud Always Free — ₹0/month)

Runs **both** the FastAPI backend and Next.js frontend 24/7 with automatic HTTPS (Let's Encrypt via Caddy), **zero cold starts**, same-origin `/api/v1/*` routing, and **no Vercel Hobby commercial-use restriction**.

## 1. Create Free VM
1. Sign up for **Oracle Cloud Always Free** (Ubuntu 24.04 LTS, Ampere ARM `VM.Standard.A1.Flex`: 2–4 OCPUs, 12–24 GB RAM).
2. In **OCI VCN Security List** (and `ufw` on the VM), allow ingress **TCP 80**, **TCP 443**, and **UDP 443** (plus SSH 22).

## 2. Install Docker on VM
```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker "$USER"
newgrp docker
```

## 3. Clone, Add Supabase CA Cert & Env
```bash
git clone https://github.com/developer4787-ai/CampusConnect.git
cd CampusConnect
mkdir -p backend/certs
# Upload Supabase Dashboard -> Settings -> Database -> SSL -> prod-ca-2021.crt to backend/certs/prod-ca-2021.crt
cp .env.example .env.prod
nano .env.prod
```

Required values inside `.env.prod`:
```env
DOMAIN=campus.yourdomain.com          # or :80 for initial IP-only smoke test
CORS_ORIGINS=["https://campus.yourdomain.com"]
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_ANON_KEY=<anon-key>
SUPABASE_DATABASE_URL=postgresql://<runtime-user>:<pw>@<host>:6543/postgres?sslmode=verify-full
SUPABASE_DIRECTORY_DATABASE_URL=postgresql://<reader-user>:<pw>@<host>:6543/postgres?sslmode=verify-full
DB_SSL_MODE=verify-full
DB_SSL_ROOT_CERT=/app/certs/prod-ca-2021.crt
REQUIRE_PRIVILEGED_MFA=true
EMAIL_PROVIDER=resend                 # or brevo
EMAIL_API_KEY=<api-key>
EMAIL_FROM_ADDRESS=no-reply@yourdomain.com
INTERNAL_WORKER_SECRET=<32-byte-random>
UPSTASH_REDIS_REST_URL=<optional-upstash-url>
UPSTASH_REDIS_REST_TOKEN=<optional-upstash-token>
```

## 4. Start Production Stack
```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml ps
```

## 5. Zero-Downtime Updates
```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```
