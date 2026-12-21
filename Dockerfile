FROM node:24-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/backend/package.json packages/backend/
COPY packages/frontend/package.json packages/frontend/
COPY packages/shared/package.json packages/shared/
RUN npm ci --ignore-scripts
COPY packages packages
COPY scripts scripts
ARG NEXT_PUBLIC_API_URL=/api
ARG NEXT_PUBLIC_WS_URL=/
ENV NEXT_TELEMETRY_DISABLED=1 DATABASE_URL=file:/data/chatverse.db
RUN npm run build && mkdir -p /data && chown node:node /data
ENV NODE_ENV=production
FROM build AS api
USER node
EXPOSE 3301
ENV HOST=0.0.0.0 PORT=3301
HEALTHCHECK --interval=20s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3301/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh","-c","node scripts/setup.mjs --migrate-only && exec node packages/backend/dist/main.js"]
FROM build AS web
RUN chown -R node:node packages/frontend/.next
USER node
EXPOSE 3300
CMD ["node","node_modules/next/dist/bin/next","start","packages/frontend","-H","0.0.0.0","-p","3300"]

FROM caddy:2-alpine AS gateway
FROM web AS railway
USER root
COPY --from=gateway /usr/bin/caddy /usr/local/bin/caddy
ENV PORT=8080
EXPOSE 8080
CMD ["sh","-ec","test \"$RAILWAY_VOLUME_MOUNT_PATH\" = /data && chown node:node /data && exec node scripts/railway.mjs"]
