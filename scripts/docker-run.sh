#!/bin/sh
# Runs SetScribe from its Docker image, with its window on this
# machine's display and sound through PulseAudio.
#
#   scripts/docker-run.sh [music folder]
#
# The music folder (default: the current folder) is mounted at /music, where
# the app's folder dialog finds it; tags are written there as your user.
# Settings and the recent-folder list are kept in the "setscribe-config"
# volume. SETLISTFM_API_KEY must be set in your environment; it's passed to
# the container by name, so it never appears on the command line.
# Works with WSLg (Windows 11) and with X11 on Linux.
set -eu

IMAGE=${SETSCRIBE_IMAGE:-setscribe:latest}
MUSIC=${1:-$PWD}

if [ -z "${SETLISTFM_API_KEY:-}" ]; then
  echo "Set SETLISTFM_API_KEY first: run scripts/set-api-key.sh, then open a new terminal." >&2
  exit 1
fi
if [ ! -d "$MUSIC" ]; then
  echo "No such folder: $MUSIC" >&2
  exit 1
fi
MUSIC=$(cd "$MUSIC" && pwd)

set -- --rm --init --name setscribe \
  --user "$(id -u):$(id -g)" \
  --shm-size 512m \
  -e SETLISTFM_API_KEY \
  -v setscribe-config:/config \
  -v "$MUSIC:/music"

if [ -d /mnt/wslg ]; then
  # WSLg provides X11, Wayland and PulseAudio under /mnt/wslg.
  set -- "$@" \
    -v /tmp/.X11-unix:/tmp/.X11-unix \
    -v /mnt/wslg:/mnt/wslg \
    -e DISPLAY="${DISPLAY:-:0}" \
    -e WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-wayland-0}" \
    -e XDG_RUNTIME_DIR=/mnt/wslg/runtime-dir \
    -e PULSE_SERVER=unix:/mnt/wslg/PulseServer
elif [ -n "${DISPLAY:-}" ]; then
  # X11 on Linux. The X server must accept the container, e.g. run
  # `xhost +SI:localuser:$(id -un)` once per session.
  set -- "$@" -v /tmp/.X11-unix:/tmp/.X11-unix -e DISPLAY
  PULSE="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/pulse/native"
  if [ -S "$PULSE" ]; then
    set -- "$@" -v "$PULSE:/run/pulse/native" -e PULSE_SERVER=unix:/run/pulse/native
  fi
else
  echo "No display found (no WSLg, and DISPLAY isn't set)." >&2
  exit 1
fi

exec docker run "$@" "$IMAGE"
