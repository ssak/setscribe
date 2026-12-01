# SetScribe

A desktop app that looks up a concert on [setlist.fm](https://www.setlist.fm) and uses the setlist to tag a recording of that show. It can:

- **Export an Mp3tag import file**: a text file of `date|album|title|track|disc` rows for Mp3tag's _Text file → Tag_ import.
- **Write tags straight into audio files**: FLAC, MP3, AAC, and AAC or ALAC in M4A. It compares each file's existing tags with the new values field by field and writes only the fields you tick.

It's built for live-recording collections (Grateful Dead tapes in particular). Those folders often have a tuning track, songs split across several files, odd track numbering and typo-ridden titles. So the setlist is shown beside the folder's files, row by row, and you line the two up before anything is written.

Built with Electron 45, React 19, TypeScript 6 and electron-vite, with tag writing for MP3/AAC/M4A by [node-taglib-sharp](https://github.com/benrr101/node-taglib-sharp).

Copyright © 2026 Steve Sak. SetScribe is free software under the GNU General Public License v3 or later; see [LICENSE](LICENSE). It comes with no warranty.

---

## Contents

- [Quick start](#quick-start)
- [The setlist.fm API key](#the-setlistfm-api-key)
- [Running for development](#running-for-development)
- [Packaging a standalone app](#packaging-a-standalone-app)
- [Docker](#docker)
- [Server deployment](#server-deployment)
- [How it works](#how-it-works)
- [Project layout](#project-layout)
- [Testing](#testing)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Quick start

```bash
npm install
npm run dev   # asks for your setlist.fm API key the first time (see below)
```

The header shows how far you've got through the three steps (**Folder**, **Show**, **Tags**) in the middle, and keeps the app's controls apart on the right: help (**?**), the API key, and a light/dark theme toggle. **Help** (the **?** button or <kbd>F1</kbd>) explains each step, lining up, writing and the API key, and lists common problems; the small ⓘ buttons beside the trickier controls open it at the matching section.

1. **Choose the show's folder** in the sidebar on the left (above the main area on narrow windows) with **Choose folder…**. The dialog starts beside the last folder you opened, and **Recent folders…** reopens one directly. **Reload** reads the open folder's files again (after you've changed them in another program) without closing the show. Its files are listed in the sidebar at once; click a file's ▶ to listen. The player is docked at the bottom of the window, plays the next file when one ends, and **+30s** skips past crowd noise.
2. **Find the show.** The search is filled in from the folder, ready for you to check and click **Find shows** (nothing is searched until you do): the band from the files' artist tags or the folder name (`gd85-09-03…` → Grateful Dead), the date from the files' date tags or the folder name. A note says where each came from. You can also search without a folder, or change the values first:
   - **No date:** browse every year the band played, then expand a year to see its shows in date order.
   - **A year (`1977`) or year and month (`1977-05`):** all matching shows, in date order.
   - **A full date (`1977-05-08`):** that day's show (or early and late shows).

   If a search finds exactly one show, it opens straight away; otherwise click **Open** on the one you want. The open show replaces the search in the main area, headed by a ticket with its date, band, album title, venue and track count. **Change show** goes back to the search just as you left it, without closing the show (**← Back to …** returns to it). Each new search closes the show that was open. Choosing another folder starts over: any open show is closed and the search is filled in from that folder.

   If the band name is ambiguous ("grateful", "genesis"), you choose from a list of bands with setlist.fm's description of each.

3. Check the album title. If the show doesn't fit `yyyy-mm-dd Venue - City, State`, you're asked for one.

   **Have the taper's text file?** **Use text file**, beside **Find shows**, opens a file chooser in the folder with the most likely setlist text file selected (such as an etree.org info file; of several, the one whose track count best fits the audio files), and fills in the show from the file you choose. The track titles come from its list, the date, venue and city from its header, and each track goes beside the file its number names (`d1t01`, `s2t03`, `101`), otherwise in order. A file that lists no setlist gets a warning instead. See [Setlist text files](#setlist-text-files-srcsharedsetlist-textts).

   **No show on setlist.fm?** **Edit tags**, beside **Find shows**, opens the same editor with the files' own tags instead: a track per file titled from its title tag (or its name), and the album, artist, album artist and date the files share (artist and date otherwise from the folder name). **Find the show** goes back to the search. Without a folder open (or with one that has no audio files), Edit tags says so instead.

4. **Line the setlist up with your files.** Your files are on the left, in folder order, and setlist.fm's tracks on the right; the track in each row is written to the file in that row. Drag tracks, insert or duplicate rows, and tick **Not a song** for tuning or crowd files until each track sits beside its file. When the files' titles match the setlist, **Line up by titles** does this in one click (and can be undone). Edit the album title, artist, album artist, date and track titles as needed.
5. Choose how to export with **Export as**:
   - **Write to audio files** (the default): click **Write N fields to M files** in the write bar pinned above the player. **Review changes**, open to start with, shows each file's current and new values; untick fields there to write only some.
   - **Text file for Mp3tag**: copy the rows or save them as a `.txt` file.

---

## The setlist.fm API key

The app needs a free setlist.fm API key (free for non-commercial use). Apply at <https://www.setlist.fm/settings/api>.

**The simplest way is to let the app ask.** When it starts without a key, a dialog asks for one. The key is checked with one small setlist.fm request, and only saved if setlist.fm accepts it. It's saved in `api-key.json` in the app's settings folder (`%APPDATA%\setscribe` on Windows, `~/.config/setscribe` on Linux), readable only by you and encrypted with the system's protection: Windows DPAPI, the macOS Keychain, or the Linux keyring. On Linux or WSL without a keyring, it's saved unencrypted, and the dialog says so.

- **Changing or removing it:** the key button at the top of the window opens the same dialog, to enter a new key or remove the saved one.
- **A rejected key:** if setlist.fm later rejects the saved key, the dialog opens again.

The key stays in the Electron main process and never reaches the web page; the page only learns where it comes from.

**The environment variable wins.** If **`SETLISTFM_API_KEY`** is set, the app uses it and doesn't ask, and a saved key is ignored until the variable is unset. Use the variable for development, Docker, or anywhere you'd rather not save the key in the app. It has to be visible to the app when it starts:

| How you start the app             | How to provide the key                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev` / `npm run preview` | Run `scripts/set-api-key.sh` once (Bash) or `scripts\set-api-key.cmd` (Windows); or `export SETLISTFM_API_KEY=…` in the same shell, or `SETLISTFM_API_KEY=… npm run dev` |
| Packaged app on **Windows**       | Run `scripts\set-api-key.cmd` once, or `setx SETLISTFM_API_KEY "…"` (or _System Properties → Environment Variables_), then start the app from the Start menu             |
| Packaged app on **macOS**         | `launchctl setenv SETLISTFM_API_KEY "…"` (lasts until reboot), or start it from Terminal: `SETLISTFM_API_KEY=… /Applications/SetScribe.app/Contents/MacOS/SetScribe`     |
| Packaged **Linux** AppImage       | `SETLISTFM_API_KEY=… ./SetScribe-0.1.0.AppImage`, or add the variable to your desktop session's environment                                                              |

Never commit the key. Keep it outside the repo, as below.

**The quickest way to set the variable is a script.** It asks for the key without showing it, then sets it permanently:

- **Bash (Linux, WSL, macOS):** `scripts/set-api-key.sh`. Run it as `. scripts/set-api-key.sh` (in bash) to set it in the current shell too. It does the [Bash](#bash-linux-wsl-macos) steps below for you.
- **Windows:** double-click `scripts\set-api-key.cmd`, or run `powershell -ExecutionPolicy Bypass -File scripts\set-api-key.ps1`. It sets the key as a user environment variable, as in the [Windows](#windows-powershell-or-command-prompt) steps below.

Run either one again to replace the key. Both warn you if what you entered doesn't look like a setlist.fm key. To set it by hand instead:

### Bash (Linux, WSL, macOS)

`scripts/set-api-key.sh` does the "every time you open a shell" setup below for you.

**For the current shell only:**

```bash
export SETLISTFM_API_KEY='your-key'
npm run dev
```

**Every time you open a shell:** keep the key in a private file and load it from `~/.bashrc`:

```bash
mkdir -p ~/.config
printf "export SETLISTFM_API_KEY='%s'\n" 'your-key' > ~/.config/setscribe.env
chmod 600 ~/.config/setscribe.env    # readable only by you
echo '[ -f ~/.config/setscribe.env ] && . ~/.config/setscribe.env' >> ~/.bashrc
source ~/.bashrc
```

(With zsh, the default on macOS, use `~/.zshrc` in place of `~/.bashrc`.)

**Check it's set:** `echo "${SETLISTFM_API_KEY:+set}"` prints `set` without showing the key.

**WSL:** WSL shells don't see variables set on the Windows side, so set the key in your WSL shell as above, even if it's also set in Windows.

### Windows (PowerShell or Command Prompt)

**For the current window only:**

```powershell
# PowerShell
$env:SETLISTFM_API_KEY = 'your-key'
npm run dev
```

```bat
:: Command Prompt
set SETLISTFM_API_KEY=your-key
npm run dev
```

**Permanently, for your user account:**

```powershell
# PowerShell (or use setx SETLISTFM_API_KEY "your-key" in either shell)
[Environment]::SetEnvironmentVariable('SETLISTFM_API_KEY', 'your-key', 'User')
```

Or, without a shell: Start menu → _Edit environment variables for your account_ → **New…**, with name `SETLISTFM_API_KEY` and the key as the value.

A permanently set variable is only seen by programs started **after** it was set. Close and reopen your terminal (and VS Code, if you run the app from its terminal), or sign out and back in before starting the packaged app from the Start menu.

**Check it's set:** in a new window, `if ($env:SETLISTFM_API_KEY) { 'set' }` (PowerShell) or `if defined SETLISTFM_API_KEY echo set` (Command Prompt).

---

## Running for development

### Requirements

- **Node.js 22 or newer** (developed on Node 24) and npm.
- On **WSL2**: Windows 11's WSLg, for the app window, and these libraries, which Electron needs:
  ```bash
  sudo apt install -y libnss3 libnspr4 libasound2t64
  ```

`npm install` downloads Electron's binary. If that download was interrupted and `npm run dev` says _"Electron uninstall"_, run `node node_modules/electron/install.js`.

### Ways to run

| Command                           | What it does                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                     | Starts the app with hot reload. Renderer (React) changes appear instantly; main/preload changes restart the app. React DevTools is loaded automatically (dev only). |
| `npm run build`                   | Type-checks, then builds main, preload and renderer into `out/`.                                                                                                    |
| `npm run preview`                 | Runs the built app from `out/`, close to how the packaged app behaves.                                                                                              |
| `npm test`                        | Runs all unit tests once (Vitest).                                                                                                                                  |
| `npm run test:watch`              | Re-runs affected tests as you edit.                                                                                                                                 |
| `npm run coverage`                | Tests plus a coverage report (`coverage/`).                                                                                                                         |
| `npm run typecheck`               | TypeScript checks for the Node side and the web side.                                                                                                               |
| `npm run lint` / `npm run format` | ESLint / Prettier.                                                                                                                                                  |

### Debugging in VS Code

`.vscode/launch.json` has a **Debug All** configuration. It starts the app with source maps and attaches to both the main process (Node debugger) and the renderer (Chrome debugger), so breakpoints work in `src/main/**` and `src/renderer/**`. Recommended extensions (ESLint, Prettier, Error Lens, Pretty TypeScript Errors) are listed in `.vscode/extensions.json`, and VS Code offers to install them.

You can also open Chromium DevTools in the running app with **Ctrl+Shift+I**. The **Components** and **Profiler** tabs come from React DevTools.

---

## Packaging a standalone app

Packaging uses [electron-builder](https://www.electron.build), configured in the `build` key of [`package.json`](package.json). Output goes to `dist/`.

| Command                                            | Produces                                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run package`                                  | An unpacked app folder for the current OS, e.g. `dist/linux-unpacked/setscribe`. This is the quickest way to test a packaged build; no installer. |
| `npm run dist`                                     | The installer for the current OS: **Windows** NSIS `.exe`, **macOS** `.dmg`, **Linux** `.AppImage`.                                               |
| `npx electron-builder --win` / `--mac` / `--linux` | A specific platform (after `npm run build`).                                                                                                      |

What ends up in the package: the built `out/` folder, `package.json`, and the runtime `dependencies` (notably `node-taglib-sharp`), inside `resources/app.asar`. The unpacked Linux app is about 290 MB, mostly Electron itself.

**Building for each platform:**

- **Build on the target OS** where you can. macOS `.dmg` files can only be built (and signed) on macOS.
- **Windows installer:** a setup wizard. It asks whether to install for just you (no admin rights needed; default folder `%LOCALAPPDATA%\Programs\setscribe`) or for all users (admin; `C:\Program Files\setscribe`), and lets you change the folder. It adds Start menu and desktop shortcuts and an uninstaller. Settings and recent folders are kept separately in `%APPDATA%\setscribe`, and uninstalling leaves them. The options are in the `nsis` key of package.json.
- **Windows from WSL:** to build the Windows installer from a WSL checkout, run `npm install` and `npm run dist` from a Windows shell in a Windows-side copy of the repo. Cross-building Windows targets on Linux requires Wine.
- **No app icon yet:** add `build/icon.png` (512×512), and `build/icon.ico` / `build/icon.icns` for Windows / macOS. `directories.buildResources` already points at `build/`.
- **Unsigned builds:** builds are unsigned, so Windows SmartScreen and macOS Gatekeeper will warn. Signing needs a code-signing certificate configured in electron-builder.
- **Metadata:** `author` and `license` are set in `package.json`; a fuller `description` would help Linux `.deb`/`.rpm` targets.

Remember that the packaged app still needs `SETLISTFM_API_KEY` in its environment (see above).

---

## Docker

**Installing Docker (WSL):** run [`scripts/install-docker-wsl.sh`](scripts/install-docker-wsl.sh) as your normal user (it asks for your sudo password). It installs Docker Engine inside WSL from Docker's repository (after checking the signing key's fingerprint), starts it with systemd, sets rotating logs, and adds you to the `docker` group; `--dry-run` shows what it would do. Docker Engine in WSL is preferred over Docker Desktop here: the run script passes WSLg's display and sound through from your distro. Don't use both at once. Note that `docker` group members can get root on that Linux.

A [`Dockerfile`](docker/Dockerfile) builds and runs the app in containers, so nothing but Docker is needed on the machine. It's a desktop app, so the container shows its window on your display (WSLg on Windows 11, or X11 on Linux) and plays sound through PulseAudio.

| Command                                                          | What it does                                                                                                               |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `npm run docker:build` (`scripts/docker-build.sh`)               | Typechecks, lints and tests, then builds the app image `setscribe:latest` (set `SETSCRIBE_IMAGE` to name it differently).  |
| `npm run docker:test` (`… --test`)                               | Only the typecheck, lint and tests, as image `setscribe:test`. Useful in CI.                                               |
| `npm run docker:dist` (`… --dist`)                               | Builds the Linux AppImage and copies it to `dist/docker/`.                                                                 |
| `npm run docker:run -- /path/to/music` (`scripts/docker-run.sh`) | Runs the app. The folder (default: the current one) is mounted at `/music`; choose show folders under `/music` in the app. |

**Stages:** `test` (install, typecheck, lint, test) → `build` (`electron-vite build`, then `electron-builder --linux AppImage dir`) → `dist` (only the AppImage) or `runtime` (Debian slim with Electron's libraries and the unpacked app). The tests gate every build.

**Running:**

- **API key:** export `SETLISTFM_API_KEY` first (or run `scripts/set-api-key.sh` once and open a new terminal). The run script passes it into the container by name, so the key isn't on the command line or in the image.
- **Your files stay yours:** the container runs as your user and group id, so tagged files keep their owner.
- **Settings and recent folders** persist in the `setscribe-config` volume. Remove it with `docker volume rm setscribe-config`. If you used the app under an earlier name (setsage, setwise or setlistapp), copy the old volume once, e.g. `docker run --rm -v setsage-config:/from -v setscribe-config:/to alpine cp -a /from/. /to/`.
- **WSLg** is detected automatically: the script mounts `/mnt/wslg` and `/tmp/.X11-unix` for the display and sound.
- **X11 on Linux:** allow the container to connect once per session with `xhost +SI:localuser:$(id -un)`. Sound works when PulseAudio (or PipeWire's Pulse server) is running for your user.
- **Sandbox:** Chromium's own sandbox needs kernel privileges Docker doesn't grant, so the container runs Electron with `--no-sandbox`. The container is the isolation boundary instead. The page still runs with context isolation and a locked-down preload bridge.

Files: [`docker/Dockerfile`](docker/Dockerfile), [`docker/Dockerfile.dockerignore`](docker/Dockerfile.dockerignore) (keeps `node_modules`, builds, `.git` and any `env.sh`/`.env` files out of the build context; BuildKit reads it because it sits beside the Dockerfile), [`docker/entrypoint.sh`](docker/entrypoint.sh), [`scripts/docker-build.sh`](scripts/docker-build.sh), [`scripts/docker-run.sh`](scripts/docker-run.sh).

---

## Server deployment

**There is no server to deploy.** This is a desktop application:

- **Nothing listens on a port.** There's no web server or backend service.
- **setlist.fm is called directly** from the user's machine, from the Electron main process.
- **Audio files are read and written locally,** wherever the app runs.

What _can_ run on a server:

- **Building installers on a build server or CI:** `npm ci && npm test && npm run dist` on runners for each OS (Windows, macOS, Linux), keeping the files under `dist/` as build artifacts. The tests don't need network access or an API key.
- **Tagging files that live on a NAS or file server:** run the desktop app on a workstation that has the share mounted, and choose the folder on the share. Writes are safe over network shares (see [Safety](#safety)). The app does need write permission on the folder, because it creates a temporary file there.

Running it headless (for example as a scheduled job on a server) isn't supported. Electron needs a display, and lining tracks up with files and choosing fields are manual steps. The core logic is in plain TypeScript modules that don't depend on the UI (`src/main/audio/`, `src/main/setlistfm/`, `src/shared/`), so a command-line or service front end could be built on them.

---

## How it works

### Architecture

Electron runs two kinds of process, and this app keeps privileged work in the main one:

```
┌──────────────── Renderer (React, sandboxed web page) ────────────────┐
│ App → StepHeader, folder sidebar, ShowFinder, AlbumPanel (ShowHero,   │
│       AudioExport or TextExport), PlayerBar, TitlePrompt              │
│ Calls window.api.* only                                               │
└──────────────────────────────┬───────────────────────────────────────┘
        preload: contextBridge exposes window.api; every call goes
        through the typed IPC contract in shared/ipc.ts
┌──────────────────────────────┴───────────────────────────────────────┐
│ Main process (Node)                                                   │
│ ipc/: checks each call's arguments (zod), runs the handler, and       │
│       returns { ok, value } or { ok: false, message }                 │
│ setlistfm/: SetlistService (client with pacing, cache, lookups)       │
│ audio-folder.ts: AudioFolderSession (the picked folder, writes)       │
│ text-export.ts: the Mp3tag file                                       │
│ audio/: format detection and tag reading/writing                      │
└───────────────────────────────────────────────────────────────────────┘
```

- **The page can't touch the disk directly.** It runs in Electron's sandbox with `contextIsolation` on, and can only ask the main process to do the specific things `window.api` offers.
- **Every request is checked at the boundary.** Each IPC channel's arguments are validated against a schema ([`src/main/ipc/schemas.ts`](src/main/ipc/schemas.ts)) before any handler runs, and failures come back as plain messages rather than Electron's wrapped errors.
- **The API key stays in the main process.**
- **Writes are restricted to the folder you picked** in the folder dialog, and only to audio files the main process found there.
- **Links open in your browser,** and only `http(s)` and `mailto` links are followed.

### 1. Finding the show ([`src/main/setlistfm/`](src/main/setlistfm/), [`ShowFinder.tsx`](src/renderer/src/ShowFinder.tsx))

- **Band:** _Grateful Dead_ uses a built-in MusicBrainz ID. Other bands are found with setlist.fm's artist search (`/search/artists`, sorted by relevance).
  - **Picked automatically** only when exactly one band's name matches what you typed (ignoring case, punctuation and a leading "The") _and_ setlist.fm ranks it first. "phish" goes straight to Phish.
  - **Otherwise you choose** from a list, with exact name matches first and setlist.fm's description of each band ("English rock band", "Grateful Dead tribute band"). "grateful" matches a tribute band called _Grateful_, so you're asked.
  - **Page 2 is checked too** when page 1 has no exact name match ("the band" finds _The Band_ there). **More bands…** loads further pages.
- **Date:** typed as `yyyy`, `yyyy-mm` or `yyyy-mm-dd` (single-digit months and days are accepted); anything else is refused before searching.
- **Filled in from the folder** ([`src/shared/folder-hints.ts`](src/shared/folder-hints.ts)), when a folder is chosen; nothing is searched until you click **Find shows**.
  - **Band:** the files' `ARTIST` (else `ALBUMARTIST`) tag that most files share; otherwise the folder name, either a written-out name before the date ("Grateful Dead - 1985-09-03") or a known taper abbreviation (`gd`, `jgb`, `jg`, `ph`, `abb`, `wsp`, `dmb`, `sci`, `lf`, `rd`, `phil`, `nrps`, `dso`).
  - **Date:** the files' `DATE` tag (`1985-09-03`, `1985/09/03`, `1985-09` or `1985`) or a date in the folder name (`gd85-09-03`, `1985.09.03`, `ph1997_11_22`), whichever is more specific (tags on a tie). Two-digit years up to this year's are 20xx, the rest 19xx.
  - Choosing a folder always starts over: any open show is closed, and the search is filled in only from the new folder (an earlier search is cleared). If the folder suggests nothing, the search starts empty and doesn't run.
  - **Full date:** `/search/setlists?artistMbid=…&date=dd-MM-yyyy`, listed like any other search.
  - **Year or year and month:** every page of `/search/setlists?artistMbid=…&year=yyyy`, filtered to the month, oldest first.
  - **No date:** the first and last years come from the newest and oldest pages of `/artist/{mbid}/setlists` (two requests). Each year is then counted in the background with one request, and years with no shows are hidden (for the Grateful Dead, 1996–2014). Expanding a year lists its shows, oldest first.
- **Opening a show:** a search that finds a single show opens it straight away; otherwise you click **Open**. The list then folds away behind **Choose another show**. Each new search closes the open show (and any unsaved edits to it). Opening uses the copy already fetched for the list, otherwise `/setlist/{id}`.
- **Pacing:** setlist.fm allows about 2 requests a second, so requests are spaced at least 550 ms apart. Requests you're waiting for go ahead of background year counts, and a _429 Too Many Requests_ is retried once after a pause.
- **Caching:** everything fetched is kept for the session, so browsing back and forth costs no extra requests.
- **Track numbers:** songs are numbered continuously across sets (1…N).
- **Disc numbers:** each new set starts a new disc, and encores stay on the previous set's disc.
- **Networking:** requests go through Electron's `net.fetch` (Chromium networking). That means IPv4/IPv6 fallback, system proxies and a 15-second timeout. It sends `Accept-Language: en`, because setlist.fm rejects locales such as `en-US` with _406_.
- **Errors:** 404 means "no results". Other errors become plain-language messages (bad key, rate-limited, offline, timed out, setlist.fm down).

### Setlist text files ([`src/shared/setlist-text.ts`](src/shared/setlist-text.ts))

Recordings traded on etree.org and the Live Music Archive usually come with a text file describing the show. Their layout varies from taper to taper, so the parser reads what it can and leaves the rest:

- **Which file:** when a folder is opened, its `.txt` files (up to 40, each under 512 KB) are read, as UTF-8 or, if that isn't valid, Windows-1252 ([`setlist-files.ts`](src/main/setlist-files.ts)). Those that list tracks are ranked by how well their track count fits the audio files, and **Use text file** opens the file chooser with the best one selected (or none, if no file lists a setlist). Checksum and `shntool` length listings list no tracks, so they're never preselected. Any file can be chosen; only that file is read.
- **Track lines:** a number, then the title: `d1t01 - Title`, `s1t01 - Title`, `101-d1t01 - Title`, `101 - Title`, `01 - Title`, `1. Title`, `1) Title` or `01 Title`. Only lines numbered the way most of them are count, so numbered notes ("1) Traffic was confirmed…") and checksum or length lines are left out. When notes mention a track again ("d1t02 - removed click"), the first line wins.
- **Titles** lose their times (`4:23`, `(4:59)`, `[5:53]`), segue marks (`->`, `>`, `//`, `*`, `%`, `#`) and encore markers (`[enc]`, `E:`, `Encore:`).
- **Header:** labelled lines win (`Band:`, `Date:`, `Venue:`, `Location:`, `City`, `State`). Otherwise the date is found in any common form (`November 06, 1977`, `11/6/77`, `1977-11-06`), not counting release or seeding dates. The artist is on the line before it, or before it on the same line. The venue and `City, ST` follow it, or come just before it. A place needs a two-letter state, a US state, a Canadian province or a country, so `Cotterrell Gym, Colgate University` stays part of the venue.
- **Pairing** ([`album.ts`](src/renderer/src/album.ts)): when at least 80% of the listed tracks name a disc and track (`d1t03`, `s2t01`, `103`) that matches a file's name, each goes beside that file. Otherwise they pair in order, so a list numbered by set isn't forced onto files numbered by disc. Each track takes its file's disc. Files the text has no track for keep their own title, tracks left over go at the end, and tuning or crowd tracks are marked _Not a song_.
- **Album title:** built as for a setlist.fm show; if the text lacks the venue, city or state, you're asked for it. The artist and date fall back to the files' tags or the folder name.

On a collection of 952 Grateful Dead recordings, the chosen file lists exactly as many tracks as the folder has files for 850 of them, and the date, venue and city are found for over 90%.

### 2. Album title ([`src/shared/album-title.ts`](src/shared/album-title.ts))

- **Format:** `yyyy-mm-dd Venue - City, State`, e.g. `1977-05-08 Barton Hall, Cornell University - Ithaca, NY`.
- **When you're asked instead:** if there's no state (common outside the US), no city, an "Unknown Venue", a venue name already containing " - ", or a date that isn't valid, the app asks you for the title. The suggestion it prefills falls back to the country where the state is missing.

### 3. Editing ([`AlbumFields.tsx`](src/renderer/src/AlbumFields.tsx), [`TrackTable.tsx`](src/renderer/src/TrackTable.tsx))

The downloaded show becomes an editable album, and both exports use the edited version. When writing to audio files, the track list is also the line-up table, with your files in a column on its left.

- **Album fields:** album title, artist, album artist (which follows artist while they're equal) and date.
- **Track list:** edit titles and disc numbers (Enter in a title moves to the next one with its text selected, Shift+Enter to the one before), add and delete tracks, and reorder them by dragging a row's handle (mouse, touch or pen) or with ↑/↓ on the focused handle. A line shows where the track will land; Escape cancels a drag.
- **Row actions:** _Insert above_ adds an empty row at that point; _Duplicate_ copies a track just below itself (for a song split across two files). The new row's title box takes the cursor.
- **Not a song:** tick it for tuning, crowd or banter files. The row is still numbered in file order and tagged with the album, so the show plays in order; its title comes from the file (or "Tuning"). The heading counts songs and other tracks separately.
- **Numbering:** track numbers always follow list order.
- **Stable ids:** each track has an id that never changes, so React keeps rows (and focus) steady while you edit and reorder.
- **Exports wait for a complete album:** they're disabled while there's no album title, no tracks, or an untitled track. They're disabled rather than hidden, so a chosen folder isn't lost.

### 4. Choosing the folder ([`src/main/recent-folders.ts`](src/main/recent-folders.ts))

- The last 10 folders opened are remembered in `recent-folders.json` in the app's user-data folder (e.g. `~/.config/setscribe` on Linux, `%APPDATA%\setscribe` on Windows). Folders that no longer exist are left out of the menu. On first start, a list saved under one of the app's earlier names (`setsage`, `setwise` or `setlistapp`, newest first) is copied over.
- **Recent folders…** reopens one without the dialog. The main process only opens folders that are in that list, so the page can't ask for an arbitrary path.
- **Reload** rescans the open folder (the same rescan that runs after writing tags). The open show, its line-up and the search are kept; files are paired by position as before.
- The folder dialog starts in the parent of the last folder opened, since shows usually sit side by side.
- On Windows and macOS the folder is also added to the system's recent items. The Linux (GTK) dialog's own _Recent_ list doesn't include folders chosen this way, hence the app's own menu.

### 5. Pairing audio files with tracks ([`src/renderer/src/audio-export/pairing.ts`](src/renderer/src/audio-export/pairing.ts))

Pairing is by position: your files are listed on the left of the track list in folder order (natural file-name order), and **track N is written to file N**. Nothing is guessed, so you always see exactly what goes where.

- **Lining up by hand:** drag a track (or press ↑/↓ on its handle) to move it beside the right file. Insert rows for files that aren't songs and mark them _Not a song_; duplicate a song that's split across two files.
- **Listening:** ▶ on a file's row plays it, and that row is highlighted. The player has **+30 s** (to skip crowd noise), **Next file**, and _Play next file automatically_ (on by default; unreadable files are skipped).
- **Line up by titles** ([`lineup.ts`](src/renderer/src/audio-export/lineup.ts)): offered only when the files' existing titles match at least half the songs (and at least two). The titles are aligned with the setlist like a diff, never out of order. Between matches, files titled tuning, crowd and the like get _Not a song_ rows; other files pair with the songs in between when the counts agree, and otherwise get rows titled from the file (e.g. both parts of a split song). Songs no file was found for move to the end. New rows take the disc of the song after them. **Undo line-up** puts the tracks back, until the tracks are edited again. Many tapes have no useful titles; then the button simply doesn't appear.
- **Extra files** (more files than tracks) are listed below the tracks and aren't tagged. **Extra tracks** show "No file in this position".
- **Unreadable files** keep their place in the order but aren't written.
- **Title matching** ([`src/shared/audio-match.ts`](src/shared/audio-match.ts)), which _Line up by titles_ uses to pair a file's current title with a setlist song. Old titles that differ aren't flagged: in a tagging app they're expected to.
  - _Similarity_ ignores case, punctuation, accents and filler words.
  - It accepts subsets: "You Ain't Woman Enough" matches "…(to Take My Man)".
  - It tolerates one typo per word of five or more letters: "Unclde" matches "Uncle".
  - Titles scoring below 0.6 count as different songs.

- **Track numbers shown:** each file's own number comes from the `TRACKNUMBER`/`DISCNUMBER` tags, or failing that the file name (`d1t03`, `1-03`, `03 Title`, `t03`). Combined numbers such as `TRACKNUMBER=302` (disc 3, track 2) are decoded. These are shown for reference only; the written numbers follow the track list.
- **Count check:** a banner warns when the folder's file count differs from the setlist's track count, and **Write** then asks you to confirm (**Go back** / **Write anyway**), explaining which files or tracks will be left out.

### 6. Comparing and writing tags

The write bar, pinned above the player, says how many fields go to how many files and how many values will change. Once every file is written (and renamed), the steps in the header start over for the next show, until the show is edited again. Under **Review changes** (open to start with; click it to fold it away), the comparison grid shows the new value and the file's current value for each file and field. Changed cells are highlighted and the old value is struck through.

- **Fields written:** TITLE, TRACKNUMBER, TRACKTOTAL, DISCNUMBER, DISCTOTAL, ALBUM, ARTIST, ALBUMARTIST and DATE (`yyyy-mm-dd`, or as much as is known).
- **Choosing fields:** every field starts ticked, except **Album** and **Date** in files that already have them, so values you chose aren't overwritten unless you tick them. Files that turn up after **Reload** get the same defaults; files already shown keep your choices. Every cell has a checkbox, with _select all_ per column, a global **Select all**, and **Select changed only**.
- **Removing a tag:** a blank value means "remove this tag".
- **Renaming files** ([`src/shared/file-names.ts`](src/shared/file-names.ts)): tick **Rename files when writing** and edit the **Name pattern**, which starts as `<track number> <artist> <track name>`. Each `<field>` is replaced by the file's new value, and the angle brackets aren't kept, so a file becomes e.g. `01 Grateful Dead Minglewood.flac`. The fields are `<track number>` (padded to two digits), `<track name>`, `<artist>`, `<disc>`, `<album>` and `<date>`, and the extension is kept. Characters that Windows, macOS or Linux don't allow in file names are dropped or replaced (`:` becomes ` -`, `/` becomes `-`). A preview lists every new name, and writing is blocked while two files would get the same name or a new name belongs to another file in the folder. Files are renamed after their tags are written; a file whose tags failed keeps its name. The main process never replaces an existing file, and moves files to temporary names first, so names can be swapped among the files being renamed. The option and the pattern are remembered.
- **Other tags are kept:** tags the app doesn't manage (genre, comments, Roon tags…) and cover art are left untouched. They're shown under "N other tags".

**Format detection** ([`src/main/audio/detect.ts`](src/main/audio/detect.ts)) reads each file's first bytes: `fLaC`, MPEG or ADTS sync words (also after an ID3 tag), or an MP4 `ftyp`. It falls back to the extension. If the two disagree, the content wins and the file is flagged, e.g. _"Named .mp3 but contains FLAC audio."_

**Tag formats** (one module each in [`src/main/audio/`](src/main/audio/)):

| Module    | Files                        | Tags                                | Notes                                                                                                                                                                                                                                                                                                               |
| --------- | ---------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flac.ts` | `.flac`                      | Vorbis comments                     | Our own reader/writer. It replaces only the comment block, reuses padding so the file size barely changes, and keeps every other block (pictures, seek tables, cue sheets) and any ID3 prefix.                                                                                                                      |
| `id3.ts`  | `.mp3`, raw ADTS `.aac`      | ID3v2.3 (v2.4 kept if already used) | Written with node-taglib-sharp. Dates use `TYER` + `TDAT` in the spec's **DDMM** order (the library would write MMDD); v2.4 files get `TDRC`. Artist, album artist and composer are read and written whole, so **AC/DC** isn't split on ID3v2.3's "/" separator. No ID3v1 tag is added if the file didn't have one. |
| `mp4.ts`  | `.m4a`, `.mp4` (AAC or ALAC) | iTunes-style atoms                  | Written with node-taglib-sharp; the date goes in `©day`. If a file has no `udta` box (the library crashes on those), an empty `udta/meta/ilst` is added first and every `stco`/`co64` chunk offset is moved so the audio is still found.                                                                            |

### Playing a track

Each file has a ▶ button, both in the sidebar's file list (before a show is open) and in the line-up table, and the playing file's row is highlighted. The player bar docked at the bottom of the window has play/pause, a position slider with times, **+30s**, **Next file**, **Stop** and _Play next file automatically_. One file plays at a time.

- **How files reach the player:** the page is sandboxed and can't read files, so the main process serves them through a private URL scheme, `setscribe-audio://folder/<file name>` ([`track-protocol.ts`](src/main/track-protocol.ts)). It serves only audio files directly in the folder you picked, rejects anything else, including other paths or files, with 404, and supports byte ranges so seeking works. The page's Content Security Policy allows that scheme for media only.
- **Formats:** FLAC, MP3, AAC and AAC in M4A play. Apple Lossless (ALAC) can't be played by Electron's built-in Chromium; the player says so if you try.
- **Writing while playing:** playback stops before tags are written (Windows can't replace a file that's open), and after writing the player fetches files afresh.

### Safety

Every write goes through [`safe-write.ts`](src/main/audio/safe-write.ts):

1. **Build a temporary copy** next to the original. FLAC is rewritten as a stream; the other formats are copied and then edited.
2. **Check it:**
   - FLAC: the size must equal the new header plus the original audio.
   - MP3, AAC and M4A: every written field must read back exactly as intended.
3. **Swap it in,** with the original's permissions, by renaming it over the original.

Any failure removes the temp file and leaves the original byte-for-byte unchanged. The audio data itself is never decoded or re-encoded.

### Text export

The text export is UTF-8 with a BOM and CRLF line endings, so Mp3tag on Windows reads non-ASCII titles correctly. A `|` inside a field becomes `/`, and line breaks become spaces, so each row always has five columns.

---

## Project layout

```
src/
  main/                      Electron main process (Node)
    index.ts                 window creation (sandboxed), services, DevTools in dev
    ipc/
      index.ts               wires each IPC channel to a service
      handle.ts              runs a handler: check arguments, return { ok, value | message }
      schemas.ts             what each channel accepts (zod)
    setlistfm/
      index.ts               SetlistService: the lookups the app makes
      client.ts              SetlistClient: API key, timeout, retries, plain-language errors
      pacing.ts              Pacer: ~2 requests/second, user requests first
      cache.ts               SetlistCache: everything fetched, for the session
      artists.ts             band search
      shows.ts               year range, year counts, show lists, opening a show
      convert.ts             setlist.fm data → tracks, show details, summaries
      api-types.ts           setlist.fm response shapes
    audio-folder.ts          AudioFolderSession: scan the picked folder, write tags into it
    recent-folders.ts        remembers recently opened folders (user-data JSON)
    setlist-files.ts         reads a folder's text files and keeps those with a setlist
    api-key.ts               the API key: environment, else saved (encrypted) in user data
    text-export.ts           save the Mp3tag text file
    track-protocol.ts        serves the picked folder's audio files to the player (setscribe-audio://)
    audio/
      index.ts               public API: listAudioFiles, detectFormat, readAudioTags, writeAudioTags
      types.ts               TagHandler interface every format implements
      detect.ts              folder listing and content-based format detection
      flac.ts                FLAC Vorbis comments
      id3.ts                 MP3 and AAC (ID3v2)
      mp4.ts                 M4A/MP4 (AAC, ALAC) and the udta/chunk-offset fix
      taglib.ts              shared node-taglib-sharp plumbing (write to copy, verify)
      safe-write.ts          temp-file-then-rename replacement
      bytes.ts               big-endian integer helpers
    test-utils/              fixtures (FLAC, MP3, AAC, MP4, ID3, setlist.fm) and temp folders
  preload/                   window.api bridge: typed calls through the IPC contract
  renderer/src/              React UI (each component's styles in its .module.css)
    App.tsx                  layout: header, folder sidebar, search or open show, player
    StepHeader.tsx           app name, the Folder / Show / Tags steps (describeSteps), controls
    ThemeSwitch.tsx          light/dark toggle (theme.ts remembers the choice)
    useOpenShow.ts           the open show, its edits, the title prompt, search vs. show view
    useApiKeyPrompt.ts       asks for the setlist.fm key at the start and when it's needed
    ShowFinder.tsx           search form, band picker, browsing (state in finder-state.ts)
    YearBrowser.tsx          years with show counts, expandable
    ShowList.tsx             shows in date order with Open buttons
    AlbumPanel.tsx           the open show: ShowHero, Export as, and the chosen export
    ShowHero.tsx             the show's ticket heading, with Change show
    AlbumEditor.tsx          AlbumFields (title, artist, album artist, date) + TrackTable
    TrackTable.tsx           the track list, with your files beside it when writing to files
    useTrackDrag.ts          drag (and ↑/↓) to reorder the track list
    album.ts                 the editable album, its problems and track count
    AudioExport.tsx          the audio export, built from audio-export/:
    audio-export/            pairing.ts (pure pairing and write summary), lineup.ts (line up
                             by titles; useLineUp applies and undoes it), useAudioFolder,
                             useFieldSelection, useTrackPlayer,
                             FileSummary and FileCell (a file with its ▶), FileDetails,
                             FolderBar, FolderFiles, PairingNotes, LineUpBar,
                             CountMismatchPrompt, SelectionBar, TriStateCheckbox, WriteBar,
                             PlayerBar, CompareGrid, CompareCell
    Modal.tsx                dialog used by the title prompt and the count warning
    SegmentedControl.tsx     pill switch used for Export as
    icons.tsx                SVG icons
    errors.ts                plain messages from IPC errors
    ProblemsNote.tsx         what to fix before exporting
    TextExport.tsx           Mp3tag rows: preview, copy, save
    TitlePrompt.tsx          album-title dialog
    ApiKeyPrompt.tsx         asks for the API key, checks it with setlist.fm and saves it
    HelpDialog.tsx           the help (? button, F1); HelpTip opens it at a section (help.ts, with useHelpDialog)
    index.css                shared styles: theme, layout, form controls, utility classes
  shared/                    pure logic and types used by both sides
    types.ts                 shared types
    ipc.ts                   the IPC contract: channels, arguments, results
    track-url.ts             the player's setscribe-audio:// URLs
    dates.ts                 the date box, setlist.fm dates
    album-title.ts           "yyyy-mm-dd Venue - City, State" rules
    mp3tag.ts                Mp3tag rows
    audio-match.ts           track numbers from tags and names; title similarity and alignment
    folder-hints.ts          band and date to search for, from a folder's name and tags
    setlist-text.ts          reading a setlist text file: tracks, date, venue, place
    tag-fields.ts            the fields written, comparison helpers
    text.ts                  plural helpers
    defaults.ts              the built-in band (Grateful Dead, known without a lookup)
docker/
  Dockerfile                 test → build → dist / runtime images (see Docker)
  Dockerfile.dockerignore    what's kept out of the build context
  entrypoint.sh              starts the app inside the container
build/
  icon.svg                   the app icon: the header's level meter on the dark background
  icon.png                   1024 px render of it, from which electron-builder makes each platform's icon
scripts/                     docker-build.sh, docker-run.sh, install-docker-wsl.sh,
                             set-api-key.sh / .ps1 / .cmd (ask for the key and set it),
                             make-icon.mjs (npm run icon: renders icon.svg to icon.png with Electron)
```

---

## Testing

There are about 900 Vitest unit tests, with every function covered. `npm run coverage` reports coverage and fails below 99% of lines, statements and functions or 97% of branches.

- **Shared logic and the main process** run in Node. The audio tests build small but valid FLAC, MP3, ADTS-AAC and M4A files (AAC and ALAC, with the movie header first or last, 64-bit offsets, and existing tags). They write to them, read the tags back, and check that the audio bytes and chunk offsets are intact and that failures leave files unchanged.
- **Electron** (dialogs, IPC, `net.fetch`) is mocked, and the setlist.fm client takes its fetch function as an option, so tests need no network or API key.
- **React components** run in jsdom with Testing Library, against a mocked `window.api`. CSS Modules are applied with unscoped class names, so tests can check state classes such as `changed` or `unpaired`.

Tests sit next to the code they cover (`*.test.ts` / `*.test.tsx`). Shared helpers live in `src/main/test-utils/` and `src/renderer/src/test-utils/`.

---

## Troubleshooting

| Symptom                                                           | Cause / fix                                                                                                                                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| "There’s no setlist.fm API key yet…"                              | You closed the key dialog. Click the key button at the top and enter your key, or set `SETLISTFM_API_KEY` (see [the API key section](#the-setlistfm-api-key)).                             |
| "setlist.fm rejected the API key"                                 | The key is wrong or revoked; check it on setlist.fm. A saved key: enter a new one in the dialog that opens. A key from `SETLISTFM_API_KEY`: fix the variable, which wins over a saved key. |
| "Couldn't reach setlist.fm…" / "…didn't answer within 15 seconds" | You're offline, or a firewall or proxy is blocking `api.setlist.fm`.                                                                                                                       |
| "No shows found for … in/on …"                                    | setlist.fm has no show for that band and date. Check the date, or leave it empty to browse the band's years.                                                                               |
| `npm run dev`: "Electron uninstall"                               | Electron's binary didn't download: `node node_modules/electron/install.js`.                                                                                                                |
| WSL: `libnspr4.so: cannot open shared object file`                | `sudo apt install -y libnss3 libnspr4 libasound2t64`                                                                                                                                       |
| Files pair with the wrong songs                                   | Track N goes into file N. Drag tracks until each sits beside its file; ▶ plays a file to check which song it is.                                                                           |
| A write fails with "…didn't save correctly"                       | The read-back check caught a value the format couldn't store (e.g. track number 0). The original file is unchanged.                                                                        |
| A write fails with `EBUSY` / `EPERM`                              | Another program (a player, Roon, Mp3tag) has the file open, or the folder is read-only. Close it and try again.                                                                            |

---

## License

Copyright © 2026 Steve Sak. SetScribe is free software under the GNU General Public License v3 or later; see [LICENSE](LICENSE). It comes with no warranty.

- **Dependencies keep their own licenses.** [node-taglib-sharp](https://github.com/benrr101/node-taglib-sharp) is LGPL-2.1-or-later; Electron, zod and the other packages are MIT-style. Electron-builder includes their notices in the packaged app.
- **setlist.fm's API terms apply separately.** The API is free for non-commercial use with your own key (see [The setlist.fm API key](#the-setlistfm-api-key)); the code's license doesn't change that.
