#!/usr/bin/env bash
# Installs Docker Engine inside this WSL Ubuntu (or Debian), from Docker's own
# package repository, and sets it up for this project:
#
#   1. checks this is WSL with systemd, and that Docker Desktop isn't also wired in
#   2. removes conflicting distro packages (docker.io, podman-docker, …) if present
#   3. adds Docker's signing key (checking its fingerprint) and repository
#   4. installs docker-ce, the CLI, containerd, buildx and compose
#   5. sets compact, rotating container logs (only if /etc/docker/daemon.json doesn't exist)
#   6. starts Docker now and at every boot
#   7. adds you to the "docker" group, so docker works without sudo
#   8. checks it works (hello-world, buildx)
#
# Usage (as your normal user; it asks for your sudo password):
#   scripts/install-docker-wsl.sh            install
#   scripts/install-docker-wsl.sh --dry-run  only print what it would do
#
# Safe to run again: steps already done are skipped.
# Note: members of the "docker" group can get root access on this Linux.
set -euo pipefail

DRY_RUN=0
case "${1:-}" in
  "") ;;
  --dry-run | -n) DRY_RUN=1 ;;
  -h | --help)
    sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *)
    echo "Unknown option: $1 (use --dry-run or --help)" >&2
    exit 2
    ;;
esac

# Docker's release signing key (https://docs.docker.com/engine/install/ubuntu/).
DOCKER_KEY_FINGERPRINT=9DC858229FC7DD38854AE2D88D81803C0EBFCD88
KEYRING=/etc/apt/keyrings/docker.asc
SOURCES=/etc/apt/sources.list.d/docker.sources
DAEMON_JSON=/etc/docker/daemon.json
PACKAGES=(docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin)
CONFLICTS=(docker.io docker-doc docker-compose docker-compose-v2 podman-docker containerd runc)

say() { printf '\n==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

# Runs a command as root, or only prints it in a dry run.
as_root() {
  if [ "$DRY_RUN" = 1 ]; then
    printf '  [dry run] sudo %s\n' "$*"
  else
    sudo "$@"
  fi
}

# Writes stdin to a root-owned file, or only prints it in a dry run.
write_root_file() {
  local path=$1
  if [ "$DRY_RUN" = 1 ]; then
    printf '  [dry run] would write %s:\n' "$path"
    sed 's/^/      /'
  else
    sudo tee "$path" >/dev/null
  fi
}

# --- 1. Checks -----------------------------------------------------------------
say "Checking this system"

[ "$(id -u)" -ne 0 ] || die "run this as your normal user, not with sudo (it calls sudo itself)."
TARGET_USER=$(id -un)

grep -qi microsoft /proc/version 2>/dev/null ||
  warn "this doesn't look like WSL; the script should still work on Ubuntu/Debian."

[ "$(ps -p 1 -o comm= 2>/dev/null)" = systemd ] ||
  die "systemd isn't running. Add '[boot]' + 'systemd=true' to /etc/wsl.conf, run 'wsl --shutdown' in Windows, then try again."

# shellcheck disable=SC1091
. /etc/os-release
case "${ID:-}" in
  ubuntu | debian) DISTRO=$ID ;;
  *) die "unsupported distribution '${ID:-unknown}' (this script handles Ubuntu and Debian)." ;;
esac
CODENAME=${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}
[ -n "$CODENAME" ] || die "couldn't tell which ${DISTRO} release this is."
ARCH=$(dpkg --print-architecture)
echo "  ${PRETTY_NAME:-$DISTRO} ($CODENAME, $ARCH), installing for user '$TARGET_USER'"

if [ -e /mnt/wsl/docker-desktop ] || readlink -f "$(command -v docker 2>/dev/null || echo /nonexistent)" | grep -q docker-desktop; then
  die "Docker Desktop's WSL integration is active for this distro. Turn it off (Docker Desktop > Settings > Resources > WSL integration) or uninstall Docker Desktop first; the two conflict."
fi

command -v curl >/dev/null || die "curl is needed first: sudo apt-get install -y curl"
if ! curl -fsSI "https://download.docker.com/linux/${DISTRO}/dists/${CODENAME}/Release" >/dev/null 2>&1; then
  die "Docker's repository has no packages for ${DISTRO} '${CODENAME}' (or download.docker.com can't be reached)."
fi

if [ "$DRY_RUN" = 0 ]; then
  sudo -v || die "sudo is needed to install packages."
fi

# --- 2. Conflicting packages ---------------------------------------------------
say "Removing conflicting packages"
installed=()
for p in "${CONFLICTS[@]}"; do
  if dpkg-query -W -f='${Status}' "$p" 2>/dev/null | grep -q "install ok installed"; then
    installed+=("$p")
  fi
done
if [ ${#installed[@]} -gt 0 ]; then
  as_root apt-get remove -y "${installed[@]}"
else
  echo "  none installed"
fi

# --- 3. Docker's key and repository --------------------------------------------
say "Adding Docker's signing key and repository"
as_root apt-get update -qq
as_root apt-get install -y -qq ca-certificates curl gnupg >/dev/null

key_file=$(mktemp)
trap 'rm -f "$key_file"' EXIT
curl -fsSL "https://download.docker.com/linux/${DISTRO}/gpg" -o "$key_file"
fingerprint=$(gpg --show-keys --with-colons "$key_file" 2>/dev/null | awk -F: '/^fpr:/ { print $10; exit }')
[ "$fingerprint" = "$DOCKER_KEY_FINGERPRINT" ] ||
  die "Docker's signing key has an unexpected fingerprint ($fingerprint); not trusting it."
echo "  key fingerprint checked: $fingerprint"
as_root install -m 0755 -d /etc/apt/keyrings
as_root install -m 0644 "$key_file" "$KEYRING"

write_root_file "$SOURCES" <<EOF
Types: deb
URIs: https://download.docker.com/linux/${DISTRO}
Suites: ${CODENAME}
Components: stable
Architectures: ${ARCH}
Signed-By: ${KEYRING}
EOF

# --- 4. Packages -----------------------------------------------------------------
say "Installing ${PACKAGES[*]}"
as_root apt-get update -qq
as_root apt-get install -y "${PACKAGES[@]}"

# --- 5. Log settings ---------------------------------------------------------------
say "Configuring container logs"
if [ -e "$DAEMON_JSON" ]; then
  echo "  $DAEMON_JSON already exists; leaving it as it is."
else
  as_root install -m 0755 -d /etc/docker
  # The "local" driver compresses logs and rotates them (100 MB per container by default).
  write_root_file "$DAEMON_JSON" <<'EOF'
{
  "log-driver": "local"
}
EOF
fi

# --- 6. Service ----------------------------------------------------------------------
say "Starting Docker now and at boot"
as_root systemctl enable --now containerd.service docker.service
as_root systemctl restart docker.service

# --- 7. docker group --------------------------------------------------------------
say "Letting '$TARGET_USER' use docker without sudo"
if id -nG "$TARGET_USER" | tr ' ' '\n' | grep -qx docker; then
  echo "  already in the docker group"
  NEW_GROUP=0
else
  as_root usermod -aG docker "$TARGET_USER"
  NEW_GROUP=1
fi

# --- 8. Check -----------------------------------------------------------------------
say "Checking the installation"
as_root docker run --rm hello-world
as_root docker buildx version
as_root docker version --format '  Docker Engine {{.Server.Version}} (client {{.Client.Version}})'

say "Done"
if [ "$DRY_RUN" = 1 ]; then
  echo "This was a dry run; nothing was changed."
elif [ "$NEW_GROUP" = 1 ]; then
  cat <<'EOF'
You were added to the "docker" group. It applies to new logins, so either:
  - run 'newgrp docker' in this terminal, or
  - run 'wsl --shutdown' in Windows and open a new WSL terminal.
Then check with 'docker run --rm hello-world' (no sudo).
EOF
fi
cat <<'EOF'
Next, in the project folder:
  npm run docker:test     typecheck, lint and test in a container
  npm run docker:build    build the app image
  npm run docker:run -- /path/to/music
EOF
