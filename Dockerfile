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

ENV BRIEFREADY_DOCKER_IMAGE=1
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/render/.cache/ms-playwright
RUN mkdir -p /opt/render/.cache/ms-playwright

COPY package.json package-lock.json ./
COPY scripts/prepare-pdfium.mjs scripts/prepare-render-playwright.mjs ./scripts/
RUN npm ci --omit=dev && \
    npx playwright install --with-deps chromium && \
    chmod -R a+rX /opt/render/.cache/ms-playwright

COPY server ./server
COPY src/lib/fontCatalogTypes.ts ./src/lib/fontCatalogTypes.ts
COPY public/font-catalog ./public/font-catalog
COPY public/design-library ./public/design-library
COPY public/visual-design-previews ./public/visual-design-previews
COPY public/dictionaries ./public/dictionaries

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000

EXPOSE 4000

CMD ["npm", "run", "start"]
