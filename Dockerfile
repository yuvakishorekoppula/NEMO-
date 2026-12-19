# Stage 1: Build frontend (Vite + PWA) and Express server bundle (esbuild)
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

COPY . .
ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

# Stage 2: Minimal non-root production runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

COPY package.json package-lock.json* ./
RUN (if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi) && npm cache clean --force

COPY --chown=node:node --from=builder /app/dist ./dist

USER node
EXPOSE 8080
CMD ["node", "dist/server.mjs"]
