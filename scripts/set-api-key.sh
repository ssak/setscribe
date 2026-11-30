#!/usr/bin/env bash
# Asks for your setlist.fm API key and sets SETLISTFM_API_KEY for every new
# shell (Linux, WSL, macOS).
#
#   scripts/set-api-key.sh        set it for new shells
#   . scripts/set-api-key.sh      ...and in this shell too
#
# The key is typed without echoing, saved to ~/.config/setscribe.env
# (readable only by you), and loaded from ~/.bashrc (and ~/.zshrc if you have
# one). Running it again replaces the key. To remove it, delete that file.
# Get a key at https://www.setlist.fm/settings/api.

# When sourced, don't change the caller's shell options or exit it.
(return 0 2>/dev/null) && sourced=1 || sourced=0

setscribe_set_key() {
  local env_file="$HOME/.config/setscribe.env"
  local load_line='[ -f ~/.config/setscribe.env ] && . ~/.config/setscribe.env'
  local key reply rc

  if [ -f "$env_file" ] || [ -n "${SETLISTFM_API_KEY:-}" ]; then
    echo "A setlist.fm API key is already set. Enter a new one to replace it,"
    echo "or press Enter to keep it."
  fi

  IFS= read -rsp 'setlist.fm API key (input hidden): ' key
  echo
  # Trim surrounding spaces (pasting often adds them).
  key="${key#"${key%%[![:space:]]*}"}"
  key="${key%"${key##*[![:space:]]}"}"

  if [ -z "$key" ]; then
    echo "Nothing entered; the key is unchanged."
    return 3
  fi
  if [[ "$key" =~ [[:space:]] ]]; then
    echo "That key contains spaces; nothing changed." >&2
    return 1
  fi
  # setlist.fm keys look like 1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f.
  if ! [[ "$key" =~ ^[0-9A-Fa-f]{8}-([0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}$ ]]; then
    read -rp "That doesn't look like a setlist.fm key. Save it anyway? [y/N] " reply
    case "$reply" in
      [Yy]*) ;;
      *) echo "Nothing changed."; return 1 ;;
    esac
  fi

  mkdir -p "$(dirname "$env_file")"
  # Written with a private umask, so the file is never readable by others.
  (umask 077 && printf 'export SETLISTFM_API_KEY=%q\n' "$key" > "$env_file")
  chmod 600 "$env_file"
  echo "Saved to $env_file (readable only by you), ending …${key: -4}."

  for rc in "$HOME/.bashrc" "$HOME/.zshrc"; do
    # ~/.bashrc is always set up; ~/.zshrc only if you use zsh.
    if [ "$rc" = "$HOME/.zshrc" ] && [ ! -f "$rc" ]; then continue; fi
    if ! grep -qsF "$load_line" "$rc"; then
      printf '\n# setlist.fm API key for SetScribe\n%s\n' "$load_line" >> "$rc"
      echo "Added a line to $rc that loads it."
    fi
  done

  export SETLISTFM_API_KEY="$key"
  return 0
}

# Returns 0 when a key was saved, 3 when nothing was entered, 1 on a refusal.
if [ "$sourced" = 1 ]; then
  setscribe_set_key && echo "SETLISTFM_API_KEY is set in this shell too."
  unset -f setscribe_set_key
  unset sourced
else
  setscribe_set_key
  status=$?
  if [ "$status" = 0 ]; then
    echo "Open a new terminal (or run: source ~/.bashrc) before starting the app."
  fi
  [ "$status" = 3 ] && status=0
  exit "$status"
fi
