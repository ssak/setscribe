#!/bin/sh
# Builds SetScribe's Docker images.
#
#   scripts/docker-build.sh          build the app image (setscribe:latest)
#   scripts/docker-build.sh --test   only typecheck, lint and test (setscribe:test)
#   scripts/docker-build.sh --dist   build the Linux AppImage into dist/docker/
#
# SETSCRIBE_IMAGE overrides the app image's name. Needs Docker with BuildKit
# (the default since Docker 23).
set -eu
cd "$(dirname "$0")/.."

IMAGE=${SETSCRIBE_IMAGE:-setscribe:latest}

case "${1:-}" in
  "" | --app)
    docker build -f packaging/docker/Dockerfile --target runtime -t "$IMAGE" .
    echo "Built $IMAGE. Run it with: scripts/docker-run.sh /path/to/music"
    ;;
  --test)
    docker build -f packaging/docker/Dockerfile --target test -t setscribe:test .
    ;;
  --dist)
    docker build -f packaging/docker/Dockerfile --target dist --output type=local,dest=dist/docker .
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
