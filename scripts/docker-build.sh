#!/bin/sh
# Builds Setsage's Docker images.
#
#   scripts/docker-build.sh          build the app image (setsage:latest)
#   scripts/docker-build.sh --test   only typecheck, lint and test (setsage:test)
#   scripts/docker-build.sh --dist   build the Linux AppImage into dist/docker/
#
# SETSAGE_IMAGE overrides the app image's name. Needs Docker with BuildKit
# (the default since Docker 23).
set -eu
cd "$(dirname "$0")/.."

IMAGE=${SETSAGE_IMAGE:-setsage:latest}

case "${1:-}" in
  "" | --app)
    docker build --target runtime -t "$IMAGE" .
    echo "Built $IMAGE. Run it with: scripts/docker-run.sh /path/to/music"
    ;;
  --test)
    docker build --target test -t setsage:test .
    ;;
  --dist)
    docker build --target dist --output type=local,dest=dist/docker .
    echo "AppImage written to dist/docker/"
    ;;
  -h | --help)
    sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
    ;;
  *)
    echo "Unknown option: $1 (use --test, --dist or --help)" >&2
    exit 2
    ;;
esac
