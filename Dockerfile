FROM node:24-bookworm-slim AS base
WORKDIR /app

FROM base AS packages
RUN npm install --global --ignore-scripts pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM packages AS production-deps
RUN pnpm install --prod --frozen-lockfile

FROM packages AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173 CACHE_DIR=/app/.cache
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json LICENSE THIRD_PARTY_NOTICES.md ./
COPY server ./server
COPY data ./data
COPY assets/fonts ./assets/fonts
RUN install -d -m 700 -o node -g node /app/.cache
USER node
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/main.ts"]
