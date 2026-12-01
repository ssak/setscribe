# syntax=docker/dockerfile:1
#
# SetScribe in Docker. Stages:
#   test     - installs dependencies, then typechecks, lints and runs the tests
#   build    - builds the app and packages it for Linux (unpacked folder + AppImage)
#   dist     - just the AppImage, for exporting with `docker build --output`
#   runtime  - a slim image that runs the app; its window is shown on the
#              host's display (see scripts/docker-run.sh)
#
# Build with scripts/docker-build.sh (or the npm docker:* scripts).

ARG NODE_VERSION=24

# --- test -------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS test
WORKDIR /app
# Install dependencies first, so this layer is reused until package*.json change.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run typecheck && npm run lint && npm test

# --- build ------------------------------------------------------------------
FROM test AS build
RUN npx electron-vite build \
 && npx electron-builder --linux AppImage dir --publish never

# --- dist -------------------------------------------------------------------
FROM scratch AS dist
COPY --from=build /app/dist/*.AppImage /

# --- runtime ----------------------------------------------------------------
FROM debian:bookworm-slim AS runtime
# Libraries Electron (Chromium + GTK) needs, PulseAudio for playback, fonts,
# certificates for HTTPS to setlist.fm, and xdg-utils for opening links.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates fonts-dejavu-core xdg-utils \
      libgtk-3-0 libnss3 libasound2 libpulse0 libgbm1 libdrm2 libxkbcommon0 \
      libxss1 libxtst6 libxshmfence1 libx11-xcb1 libxcomposite1 libxdamage1 \
      libxrandr2 libatk-bridge2.0-0 libcups2 libpango-1.0-0 libcairo2 \
 && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/dist/linux-unpacked /opt/setscribe
COPY packaging/docker/entrypoint.sh /usr/local/bin/setscribe

# Settings, the recent-folder list and the setlist.fm cache live in /config
# (mount a volume there to keep them). It's world-writable so the container
# can run as the host user's uid, which keeps tagged files owned by that user.
RUN mkdir -p /config /music && chmod 1777 /config \
 && chmod 755 /usr/local/bin/setscribe
ENV HOME=/config \
    XDG_CONFIG_HOME=/config \
    ELECTRON_DISABLE_SECURITY_WARNINGS=1
WORKDIR /music
USER 1000:1000
ENTRYPOINT ["/usr/local/bin/setscribe"]
