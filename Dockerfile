FROM node:22-bookworm-slim AS builder

WORKDIR /app
COPY package.json package-lock.json tsconfig.server.json ./
RUN npm ci
COPY server ./server
RUN npm run build:server

FROM node:22-bookworm-slim

WORKDIR /app

# Install Python 3.11 (Debian Bookworm default python3) and build tools for worker wheels
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    build-essential \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Create an isolated Python 3.11 virtual environment so `python` resolves consistently
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"

COPY server/requirements.txt ./server/requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r server/requirements.txt

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist-server ./dist-server
COPY server/migrations ./server/migrations
COPY server/python ./server/python

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000

EXPOSE 4000

CMD ["node", "dist-server/index.js"]
