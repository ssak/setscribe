#!/bin/sh
# Starts the Setlist tagger inside the container.
#
# Chromium's own sandbox needs kernel features Docker doesn't grant by default,
# so it's turned off here; the container is the isolation boundary instead.
# Extra arguments are passed on to the app.
set -eu

if [ -z "${SETLISTFM_API_KEY:-}" ]; then
  echo "SETLISTFM_API_KEY isn't set. Pass it with: docker run -e SETLISTFM_API_KEY ..." >&2
  exit 1
fi
if [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
  echo "No display: pass DISPLAY (X11) or WAYLAND_DISPLAY, or use scripts/docker-run.sh." >&2
  exit 1
fi

exec /opt/setlist/setlistapp --no-sandbox "$@"
