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
- [Documentation](#documentation): how it works, setlist text files, project layout, troubleshooting
- [Testing](#testing)
- [License](#license)

---

## Quick start

```bash
npm install
npm run dev   # asks for your setlist.fm API key the first time (see below)
```

The header holds the folder (**Choose folder…**, **Recent folders…**, **Reload**) and, on the right, help (**?**), the API key and a light/dark theme toggle. **Help** (the **?** button or <kbd>F1</kbd>) explains each part, lining up, writing and the API key, and lists common problems; the small ⓘ buttons beside the trickier controls open it at the matching section.

1. **Open the show's folder** with **Choose folder…**. The dialog starts beside the last folder you opened, and **Recent folders…** reopens one directly. **Reload** reads the files again (after you've changed them in another program), keeping your edits. The folder's files and their tags show at once, one row per file; click a file's ▶ to listen. The player is docked at the bottom of the window, plays the next file when one ends, and **+30s** skips past crowd noise.
2. **Choose where the new tags come from.** Two choices sit above the table:
   - **Search setlist.fm** opens the search in a dialog, filled in from the folder (the band from the files' artist tags or the folder name, `gd85-09-03…` → Grateful Dead; the date from the files' date tags or the folder name), ready for you to check and click **Find shows**. Nothing is searched until you do. No date browses every year the band played; a year (`1977`) or year and month (`1977-05`) lists those shows; a full date (`1977-05-08`) finds that day's show. If one show is found it opens straight away; otherwise click **Open** on the one you want. An ambiguous band name ("grateful") gives you a list of bands to choose from. Closing the dialog keeps your search for next time.
   - **Open text file** opens a file chooser in the folder with the most likely setlist text file selected (such as an etree.org info file; of several, the one whose track count best fits the files), and fills the tags in from the one you choose: track titles from its list, the date, venue and city from its header. See [Setlist text files](docs/setlist-text-files.md).
   - Or just type over the files' own tags, which is what you see when the folder opens.

   Once a show or text file is used, the choices fold into one line naming it, with **Line up by titles** and **Change source**. If the show doesn't fit the album title format `yyyy-mm-dd Venue - City, State`, you're asked for a title. setlist.fm doesn't know the genre, so the one your files share is kept.

3. **Edit what every file shares** in the strip above the table: album, artist, album artist, date and genre. A field the rows disagree on shows _Mixed_. Edits wait, marked, until you click **Apply to all rows** (or press Enter), which gives every row that value.
4. **Line the tracks up with your files.** Your files stay on the left in folder order; the tags to write are on the right, and each row's tags go into the file beside it. Drag tracks (or press ↑/↓ on a handle), insert, duplicate or delete rows until each sits beside its file; **Line up by titles** does it in one click when the files' titles match (and can be undone). Every value can be edited in its row, e.g. one track with a guest artist. A new value that differs from the file's is highlighted, with the file's current value struck through under it. **Columns** chooses which fields show (remembered for next time).
5. **Review & write**, in the bar pinned above the player, shows what will be written: each field with how many files it changes (untick a field to leave it alone), and each file's changes, one by one. **Rename files too** is there, and so is **Or save a text file for Mp3tag instead**.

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
| Packaged **Linux** AppImage       | `SETLISTFM_API_KEY=… ./SetScribe-0.2.0.AppImage`, or add the variable to your desktop session's environment                                                              |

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
- **App icon:** [`packaging/icon.png`](packaging/icon.png) (1024 px, rendered from [`icon.svg`](packaging/icon.svg) by `npm run icon`); electron-builder makes the Windows and macOS icons from it. `directories.buildResources` points at `packaging/`.
- **Unsigned builds:** builds are unsigned, so Windows SmartScreen and macOS Gatekeeper will warn. Signing needs a code-signing certificate configured in electron-builder.
- **Metadata:** `author` and `license` are set in `package.json`; a fuller `description` would help Linux `.deb`/`.rpm` targets.

Remember that the packaged app still needs `SETLISTFM_API_KEY` in its environment (see above).

---

## Docker

**Installing Docker (WSL):** run [`scripts/install-docker-wsl.sh`](scripts/install-docker-wsl.sh) as your normal user (it asks for your sudo password). It installs Docker Engine inside WSL from Docker's repository (after checking the signing key's fingerprint), starts it with systemd, sets rotating logs, and adds you to the `docker` group; `--dry-run` shows what it would do. Docker Engine in WSL is preferred over Docker Desktop here: the run script passes WSLg's display and sound through from your distro. Don't use both at once. Note that `docker` group members can get root on that Linux.

A [`Dockerfile`](packaging/docker/Dockerfile) builds and runs the app in containers, so nothing but Docker is needed on the machine. It's a desktop app, so the container shows its window on your display (WSLg on Windows 11, or X11 on Linux) and plays sound through PulseAudio.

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

Files: [`packaging/docker/Dockerfile`](packaging/docker/Dockerfile), [`packaging/docker/Dockerfile.dockerignore`](packaging/docker/Dockerfile.dockerignore) (keeps `node_modules`, builds, `.git` and any `env.sh`/`.env` files out of the build context; BuildKit reads it because it sits beside the Dockerfile), [`packaging/docker/entrypoint.sh`](packaging/docker/entrypoint.sh), [`scripts/docker-build.sh`](scripts/docker-build.sh), [`scripts/docker-run.sh`](scripts/docker-run.sh).

---

## Server deployment

**There is no server to deploy.** This is a desktop application:

- **Nothing listens on a port.** There's no web server or backend service.
- **setlist.fm is called directly** from the user's machine, from the Electron main process.
- **Audio files are read and written locally,** wherever the app runs.

What _can_ run on a server:

- **Building installers on a build server or CI:** `npm ci && npm test && npm run dist` on runners for each OS (Windows, macOS, Linux), keeping the files under `dist/` as build artifacts. The tests don't need network access or an API key.
- **Tagging files that live on a NAS or file server:** run the desktop app on a workstation that has the share mounted, and choose the folder on the share. Writes are safe over network shares (see [Safety](docs/how-it-works.md#safety)). The app does need write permission on the folder, because it creates a temporary file there.

Running it headless (for example as a scheduled job on a server) isn't supported. Electron needs a display, and lining tracks up with files and choosing fields are manual steps. The core logic is in plain TypeScript modules that don't depend on the UI (`src/main/audio/`, `src/main/setlistfm/`, `src/shared/`), so a command-line or service front end could be built on them.

---

## Documentation

More detail lives in [`docs/`](docs/):

- [How it works](docs/how-it-works.md): architecture, finding the show, the album title, editing, pairing files with tracks, writing tags, playback and safety.
- [Setlist text files](docs/setlist-text-files.md): the text-file formats read and how their tracks are paired with files.
- [Project layout](docs/project-layout.md): what each folder and file is for.
- [Troubleshooting](docs/troubleshooting.md): common messages and their fixes.

---

## Testing

There are about 900 Vitest unit tests, with every function covered. `npm run coverage` reports coverage and fails below 99% of lines, statements and functions or 97% of branches.

- **Shared logic and the main process** run in Node. The audio tests build small but valid FLAC, MP3, ADTS-AAC and M4A files (AAC and ALAC, with the movie header first or last, 64-bit offsets, and existing tags). They write to them, read the tags back, and check that the audio bytes and chunk offsets are intact and that failures leave files unchanged.
- **Electron** (dialogs, IPC, `net.fetch`) is mocked, and the setlist.fm client takes its fetch function as an option, so tests need no network or API key.
- **React components** run in jsdom with Testing Library, against a mocked `window.api`. CSS Modules are applied with unscoped class names, so tests can check state classes such as `changed` or `unpaired`.

Tests sit next to the code they cover (`*.test.ts` / `*.test.tsx`). Shared helpers live in `src/main/test-utils/` and `src/renderer/src/test-utils/`.

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the typecheck, lint, tests with coverage and the build on every pull request and on pushes to `main`.

---

## License

Copyright © 2026 Steve Sak. SetScribe is free software under the GNU General Public License v3 or later; see [LICENSE](LICENSE). It comes with no warranty.

- **Dependencies keep their own licenses.** [node-taglib-sharp](https://github.com/benrr101/node-taglib-sharp) is LGPL-2.1-or-later; Electron, zod and the other packages are MIT-style. Electron-builder includes their notices in the packaged app.
- **setlist.fm's API terms apply separately.** The API is free for non-commercial use with your own key (see [The setlist.fm API key](#the-setlistfm-api-key)); the code's license doesn't change that.
