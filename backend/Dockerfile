# Builds a small production image of the ScanDine API.
FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /app

# Install only production dependencies (copied first so Docker can cache this layer)
COPY package*.json ./
RUN npm ci --omit=dev

# Copy the source code
COPY src ./src

# Do not run as root inside the container
USER node

EXPOSE 5000

# Docker marks the container "unhealthy" if the API stops answering
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-5000}/api/health || exit 1

CMD ["node", "src/server.js"]
