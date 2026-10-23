# syntax=docker.io/docker/dockerfile:1
# =================================================================
# Next.js Standalone Docker Image - Production Ready
# Mes Aides Rénov - France Rénov
# =================================================================

# =================================================================
# Stage 1: Base image
# =================================================================
FROM node:22.23.4-alpine3.24 AS base

# Install system dependencies:
# - libc6-compat: Alpine Linux compatibility (required for some native modules)
# - curl: Required for healthcheck in production stage
RUN apk add --no-cache \
    libc6-compat \
    curl

# =================================================================
# Stage 2: Dependencies
# =================================================================
FROM base AS deps

WORKDIR /app

# Copy package manager files (context is project root)
COPY package.json yarn.lock* package-lock.json* pnpm-lock.yaml* .npmrc* ./

# Install dependencies
RUN yarn --frozen-lockfile

# =================================================================
# Stage 3: Builder
# =================================================================
FROM base AS builder

WORKDIR /app

# Copy dependencies from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy all application source files
COPY .env ./
COPY app ./app
COPY src ./src
COPY public ./public
COPY components ./components
COPY lib ./lib
COPY utils ./utils
COPY data ./data
COPY fonts ./fonts
COPY next.config.mjs tsconfig.json package.json middleware.ts postcss.config.js ./

# Build-time environment variables
# NEXT_PUBLIC_* variables are inlined at build time and cannot be changed at runtime
# These ARGs are part of Docker's cache key - if any value changes, the build layer is invalidated
# This ensures each environment (dev, recette, preprod, prod) gets correctly inlined values
ARG NEXT_PUBLIC_COMMIT_ID
ARG NEXT_PUBLIC_PACKAGE_VERSION
ARG NEXT_PUBLIC_MATOMO_URL
ARG NEXT_PUBLIC_MATOMO_SITE_ID
ARG NEXT_PUBLIC_MARDATA_URL
ARG NEXT_PUBLIC_APP_BASE_URL
ARG MAIR_SKIP_DOWNLOAD_DATA

ENV NODE_ENV=production
ENV MAIR_SKIP_DOWNLOAD_DATA=${MAIR_SKIP_DOWNLOAD_DATA}
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_COMMIT_ID=${NEXT_PUBLIC_COMMIT_ID}
ENV NEXT_PUBLIC_PACKAGE_VERSION=${NEXT_PUBLIC_PACKAGE_VERSION}
ENV NEXT_PUBLIC_MATOMO_URL=${NEXT_PUBLIC_MATOMO_URL}
ENV NEXT_PUBLIC_MATOMO_SITE_ID=${NEXT_PUBLIC_MATOMO_SITE_ID}
ENV NEXT_PUBLIC_MARDATA_URL=${NEXT_PUBLIC_MARDATA_URL}
ENV NEXT_PUBLIC_APP_BASE_URL=${NEXT_PUBLIC_APP_BASE_URL}

# Build the application
RUN yarn build

# =================================================================
# Stage 4: Runner (Production)
# =================================================================
FROM base AS runner

WORKDIR /app

# Set production environment
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Create non-root user for security
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Copy standalone build output
# Note: public and static are already included via postbuild script in package.json
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Switch to non-root user
USER nextjs

# Server configuration
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Health check
# --noproxy : le conteneur définit http_proxy ; sans cela curl demanderait au
# proxy de joindre « localhost », c'est-à-dire le sien, et le check échouerait.
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD curl -f --noproxy '*' http://localhost:3000/api/health || exit 1

# Note: Don't expose ports here, Compose will handle that for us

CMD ["node", "server.js"]