# Earth Cash On-Ramp API & Developer Console
# Multi-stage production build using Node 22 (supports --experimental-strip-types)

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
RUN npm install --no-audit --no-fund

COPY index.html tsconfig.json vite.config.ts server.ts onchainBroadcaster.ts ./
COPY public ./public
COPY db ./db
COPY src ./src
COPY firebase-applet-config.json ./

RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/onchainBroadcaster.ts ./onchainBroadcaster.ts
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json
COPY --from=builder /app/db ./db
COPY --from=builder /app/src/data ./src/data
COPY --from=builder /app/src/utils/docsExport.ts ./src/utils/docsExport.ts

RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1

CMD ["node", "--experimental-strip-types", "server.ts"]
