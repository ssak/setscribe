#!/bin/sh
# Builds the Windows installer from WSL, in a Windows-side clone of the repo.
#
#   scripts/windows-dist.sh          pull, install dependencies and build
#   scripts/windows-dist.sh --help   show this help
#
# The clone is D:\Projects\setscribe; SETSCRIBE_WIN_DIR overrides it (a WSL or
# Windows path). It builds what that clone pulls, so push your changes first.
# Needs git and Node.js installed on Windows.
set -eu

case "${1:-}" in
  "") ;;
  -h | --help)
    sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *)
    echo "Unknown option: $1 (use --help)" >&2
    exit 2
    ;;
esac

command -v wslpath >/dev/null && command -v cmd.exe >/dev/null || {
  echo "This script needs WSL with Windows interop." >&2
  exit 1
}

DIR=${SETSCRIBE_WIN_DIR:-'D:\Projects\setscribe'}
case "$DIR" in
  ?:*) DIR=$(wslpath -u "$DIR") ;;
esac
[ -d "$DIR/.git" ] || {
  echo "No clone at $DIR. Clone the repo there, or set SETSCRIBE_WIN_DIR." >&2
  exit 1
}
# cmd.exe starts in this folder; it can't start in one that's only inside WSL.
cd "$DIR"

# Runs a command with Windows' own tools. </dev/null keeps cmd.exe from reading ours.
win() {
  echo "> $*"
  cmd.exe /d /c "$*" </dev/null
}

win git pull --ff-only
win npx -y npm@12.2.3 ci
win npm run dist

echo "Built, in $(wslpath -w "$DIR/dist"):"
ls dist/*.exe
