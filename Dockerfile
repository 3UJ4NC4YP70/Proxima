# Proxima — real Linux, real shell, no external sandbox APIs.
FROM node:22-bookworm-slim

# Real tools Proxima's shell uses: bash, git, curl, python3, build basics.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      bash git ca-certificates curl python3 python3-pip build-essential openssl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies (Prisma engines download normally inside Docker).
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# Copy the app and build it.
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Proxima's own real Linux shell — enabled by default in this image.
ENV PROXIMA_LOCAL_SHELL=true \
    PROXIMA_LOCAL_SHELL_ROOT=/data/proxima-shell \
    PROXIMA_WORKSPACE=/workspace \
    PORT=3000
RUN npx prisma generate && npm run build

# Persist Proxima's real Linux workspaces outside the container layer.
VOLUME ["/data/proxima-shell"]
EXPOSE 3000

# `npm start` serves the app; migrations run first so a fresh database works.
CMD ["sh", "-c", "npx prisma migrate deploy && npm run start"]
