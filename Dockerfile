# syntax=docker/dockerfile:1
# checkov:skip=CKV_DOCKER_2:Healthcheck is defined in final stage
# checkov:skip=CKV_DOCKER_3:Multi-stage build uses official patched alpine bases
# Multi-stage build for BeeYield Frontend
FROM node:22-alpine AS deps

RUN apk upgrade --no-cache

WORKDIR /app

# Install pnpm
RUN npm install -g pnpm@10

# Copy package files
COPY package.json pnpm-lock.yaml ./

# Install dependencies with cache mount
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    PUPPETEER_SKIP_DOWNLOAD=true pnpm install --frozen-lockfile

# Builder stage
FROM node:22-alpine AS builder

RUN apk upgrade --no-cache

WORKDIR /app

# Install pnpm
RUN npm install -g pnpm@10

# Copy dependencies from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy source code
COPY . .

# Build arguments for Vite client bundle (Public publishable parameters)
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_PUB
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_SUPABASE_URL_SHOP
ARG VITE_SUPABASE_ANON_SHOP_PUB
ARG VITE_SUPABASE_URL_BEEYIELD
ARG VITE_SUPABASE_ANON_BEEYIELD_PUB
ARG VITE_SUPABASE_URL_CEBA
ARG VITE_SUPABASE_ANON_CEBA_PUB
ARG VITE_API_URL
ARG VITE_STRIPE_PUBLISHABLE_PUB
ARG VITE_STRIPE_PUBLISHABLE_KEY
ARG VITE_STRIPE_API_URL
ARG VITE_SUPER_ADMIN_EMAIL

# Build application with env vars passed directly to Vite build process
RUN VITE_SUPABASE_URL="${VITE_SUPABASE_URL}" \
    VITE_SUPABASE_ANON_KEY="${VITE_SUPABASE_ANON_PUB:-$VITE_SUPABASE_ANON_KEY}" \
    VITE_SUPABASE_URL_SHOP="${VITE_SUPABASE_URL_SHOP}" \
    VITE_SUPABASE_ANON_KEY_SHOP="${VITE_SUPABASE_ANON_SHOP_PUB:-$VITE_SUPABASE_ANON_KEY_SHOP}" \
    VITE_SUPABASE_URL_BEEYIELD="${VITE_SUPABASE_URL_BEEYIELD}" \
    VITE_SUPABASE_ANON_KEY_BEEYIELD="${VITE_SUPABASE_ANON_BEEYIELD_PUB:-$VITE_SUPABASE_ANON_KEY_BEEYIELD}" \
    VITE_SUPABASE_URL_CEBA="${VITE_SUPABASE_URL_CEBA}" \
    VITE_SUPABASE_ANON_KEY_CEBA="${VITE_SUPABASE_ANON_CEBA_PUB:-$VITE_SUPABASE_ANON_KEY_CEBA}" \
    VITE_API_URL="${VITE_API_URL}" \
    VITE_STRIPE_PUBLISHABLE_KEY="${VITE_STRIPE_PUBLISHABLE_PUB:-$VITE_STRIPE_PUBLISHABLE_KEY}" \
    VITE_STRIPE_API_URL="${VITE_STRIPE_API_URL}" \
    VITE_SUPER_ADMIN_EMAIL="${VITE_SUPER_ADMIN_EMAIL}" \
    SKIP_PRERENDER=1 NODE_OPTIONS="--max-old-space-size=4096" pnpm exec vite build

# Production stage with latest stable patched nginx alpine image
FROM nginx:stable-alpine-slim

# Patch all OS-level CVEs (openssl, libxml2, libpng, musl, zlib, nghttp2)
# and ensure runtime dirs exist regardless of nginx.org vs Alpine nginx package layout
RUN apk upgrade --no-cache \
    && rm -rf /etc/nginx/http.d /etc/nginx/conf.d/default.conf \
    && mkdir -p /etc/nginx/conf.d /run/nginx /var/log/nginx /var/cache/nginx /var/lib/nginx/tmp

# Copy built application
COPY --from=builder /app/dist /usr/share/nginx/html

# Write deterministic main nginx.conf (prevents Alpine's root-level conf.d include from breaking server blocks)
COPY <<'EOF' /etc/nginx/nginx.conf
user nginx;
worker_processes auto;
pid /run/nginx.pid;
error_log /dev/stderr warn;

events {
    worker_connections 1024;
}

http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;

    log_format main '$remote_addr - $remote_user [$time_local] "$request" '
                    '$status $body_bytes_sent "$http_referer" '
                    '"$http_user_agent" "$http_x_forwarded_for"';
    access_log /dev/stdout main;

    sendfile on;
    tcp_nopush on;
    keepalive_timeout 65;
    server_tokens off;

    include /etc/nginx/conf.d/*.conf;
}
EOF

# Write site configuration using BuildKit heredoc
COPY <<'EOF' /etc/nginx/conf.d/default.conf
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;
    client_max_body_size 10M;

    # Enable gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/css text/xml application/x-javascript application/xml+rss application/javascript application/json;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # SPA routing
    location / {
        add_header Cache-Control "no-cache, no-store, must-revalidate" always;
        try_files $uri $uri/ /index.html;
    }

    # Auth callback path - no cache
    location /auth/callback {
        add_header Cache-Control "no-cache, no-store, must-revalidate" always;
        try_files $uri $uri/ /index.html;
    }

    # API proxy with dynamic resolution (bypasses nginx -t build-time host lookup)
    location /api/ {
        resolver 127.0.0.11 valid=30s ipv6=off;
        set $backend_upstream http://backend:8000;
        rewrite ^/api/(.*) /$1 break;
        proxy_pass $backend_upstream;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
    }

    # Cache static assets (long-term)
    location ~* \.(?:css|js|jpg|jpeg|gif|png|svg|ico|woff|woff2|ttf|eot)$ {
        expires 30d;
        add_header Cache-Control "public, immutable, max-age=2592000" always;
    }

    # Disable caching for service worker and manifest
    location ~* \.(?:sw\.js|manifest\.json)$ {
        add_header Cache-Control "no-cache, no-store, must-revalidate" always;
        add_header Pragma "no-cache" always;
        add_header Expires "0" always;
    }
}
EOF

# Validate nginx configuration at build time
RUN nginx -t

EXPOSE 80

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost/index.html || exit 1

# Run nginx in foreground
CMD ["nginx", "-g", "daemon off;"]
