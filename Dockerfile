FROM node:20-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

# -----------------
# ETAPA: DEPENDENCIAS
# -----------------
FROM base AS dependencies
WORKDIR /app
COPY pnpm-lock.yaml package.json pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
# Instalar todo (incluyendo devDependencies para compilar)
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# -----------------
# ETAPA: BUILDER
# -----------------
FROM base AS builder
WORKDIR /app
COPY . .
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=dependencies /app/apps/web/node_modules ./apps/web/node_modules
RUN pnpm run build

# -----------------
# ETAPA: RUNNER API (Produccion)
# -----------------
FROM base AS runner-api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/api/dist ./dist
COPY --from=builder /app/apps/api/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/prisma ./prisma
# Opcional: Generar Prisma Client en prod
RUN npx prisma generate
EXPOSE 3001
CMD ["node", "dist/main.js"]

# -----------------
# ETAPA: RUNNER WEB (Produccion)
# -----------------
FROM base AS runner-web
WORKDIR /app
ENV NODE_ENV=production
# Solo para Next.js Standalone Mode
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./.next/static
COPY --from=builder /app/apps/web/public ./public
EXPOSE 3000
CMD ["node", "server.js"]
