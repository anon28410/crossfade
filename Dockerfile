# Stage 1: Install Node dependencies
FROM node:22-bookworm-slim AS deps

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# Stage 2: Build Next.js standalone bundle
FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# Stage 3: Fetch mkbrr binary
FROM debian:trixie-slim AS mkbrr

ARG TARGETARCH
ARG MKBRR_VERSION=1.30.0

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && set -eu; \
    case "${TARGETARCH}" in \
    amd64) arch="x86_64" ;; \
    arm64) arch="arm64" ;; \
    *) echo "Unsupported architecture: ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    curl -fsSL "https://github.com/autobrr/mkbrr/releases/download/v${MKBRR_VERSION}/mkbrr_${MKBRR_VERSION}_linux_${arch}.tar.gz" \
    | tar -xz -C /usr/local/bin mkbrr; \
    chmod 0755 /usr/local/bin/mkbrr

# Stage 4: Prebuilt smoked-salmon virtualenv
FROM ghcr.io/smokin-salmon/smoked-salmon:latest AS salmon

# Stage 5: Minimal production runner
FROM python:3.13-slim-trixie AS runner

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    ffmpeg \
    flac \
    libsox-fmt-mp3 \
    sox \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /usr/local/bin/node /usr/local/bin/node
COPY --from=mkbrr /usr/local/bin/mkbrr /usr/local/bin/mkbrr
COPY --from=salmon /app/.venv /app/.venv

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

RUN groupadd --system --gid 1001 crossfade \
    && useradd --system --uid 1001 --gid crossfade crossfade \
    && mkdir -p /app/spectrograms /data/watch /data/output /config \
    && chown -R crossfade:crossfade /app/spectrograms /data /config

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    PATH="/app/.venv/bin:${PATH}" \
    HOME="/config" \
    XDG_CONFIG_HOME="/config" \
    SALMON_CONFIG_DIR="/config/salmon" \
    WATCH_DIR="/data/watch" \
    OUTPUT_DIR="/data/output"

USER crossfade

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3000/api/system/check-tools').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
