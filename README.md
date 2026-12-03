# SetScribe

A desktop app for tagging live recordings. Open a show's folder and its files' tags appear in an editable table, one row per file. Fill in the new tags from [etreedb.org](https://etreedb.org) (no account or key needed), [setlist.fm](https://www.setlist.fm), a setlist text file kept with the recording, or by typing. Check every change, then:

- **Write the tags straight into the files**: FLAC, MP3, AAC, and AAC or ALAC in M4A. Only the fields you tick are written, and files can be renamed from their new tags at the same time.
- **Or export an Mp3tag import file**: `date|album|title|track|disc` rows for Mp3tag's _Text file → Tag_ import.

Older trades in **SHN** (Shorten), **APE**, **WavPack**, **WAV** or **AIFF** can be converted to FLAC or MP3 first: a folder of only such files offers it straight away. FLAC results are checked to hold exactly the same audio, and any `.md5` or `.st5` checksums in the folder are checked first. The originals can go into a subfolder with copies of the text files, stay in place, or go to the trash (Recycle Bin; under WSL, where there's none for Windows drives, they're deleted permanently). SHN files carry no tags, so afterwards the artist, date and titles come from a text file in the folder that lists the tracks; without one, the setlist.fm search opens, filled in from the folder's name.

**From a CD** (or any folder that can't be written to), the new files are saved in a folder named after the CD inside an output folder you choose once (it's remembered), with copies of the text, info and checksum files (`.txt`, `.nfo`, `.log`, `.cue`, `.ffp`, `.sfv`, `.md5`, `.st5`). The rip runs in the background, so other folders can be tagged meanwhile: once started, it moves to the inbox in the header, where a click shows its progress (and Hide puts that away again). When it's done, it waits in the inbox in the header, whose badge counts the finished rips (a system notification appears too if SetScribe isn't in front). Click the inbox to open or dismiss each one. **Audio CDs** are ripped the same way on every system: Linux shows their tracks as WAV files and macOS as AIFF, and on Windows SetScribe reads the `.cda` tracks through Windows' CD driver (each track twice, kept only if both reads match). A CD can be ripped to uncompressed WAV too, though WAV files can't be tagged until they're converted.

It's built for live-recordings of shows which often have tuning, banter, or audience noise as tracks. So the new tags sit beside the folder's files, row by row, and you line the two up before anything is written.

Built with Electron 45, React 19, TypeScript 6 and electron-vite, with tag writing for MP3/AAC/M4A by [node-taglib-sharp](https://github.com/benrr101/node-taglib-sharp), for FLAC by its own Vorbis comment writer, and conversion by a bundled [ffmpeg](https://ffmpeg.org) ([ffmpeg-static](https://github.com/eugeneware/ffmpeg-static)).

Copyright © 2026 Steve Sak. SetScribe is free software under the GNU General Public License v3 or later; see [LICENSE](LICENSE). It comes with no warranty.

---

## Contents

- [Installing](#installing)
- [Using it](#using-it)
- [The setlist.fm API key](#the-setlistfm-api-key)
- [Running for development](#running-for-development)
- [Packaging a standalone app](#packaging-a-standalone-app)
- [Docker](#docker)
- [Server deployment](#server-deployment)
- [Documentation](#documentation): how it works, setlist text files, project layout, troubleshooting
- [Testing](#testing)
- [License](#license)

---

## Installing

**With an installer, nothing else is needed**: no Node.js, npm or build tools. The Windows installer is on the [project page](https://ssak.github.io/setscribe/) and with each [release](https://github.com/ssak/setscribe/releases/latest). For macOS and Linux, build one with `npm run dist` (see [Packaging a standalone app](#packaging-a-standalone-app)):

- **Windows:** run `SetScribe-Setup-0.5.2.exe`. It asks whether to install for just you or for all users, and adds Start menu and desktop shortcuts.
- **macOS:** open `SetScribe-0.5.2.dmg` and drag SetScribe to Applications.
- **Linux:** make `SetScribe-0.5.2.AppImage` executable (`chmod +x`) and run it.

The builds aren't signed, so Windows SmartScreen and macOS Gatekeeper warn the first time; choose to run it anyway. Nothing else is needed to start: etree searches work without any key, and a [setlist.fm API key](#the-setlistfm-api-key) is asked for only if you search setlist.fm.

**Running from source** needs Node.js and npm (see [Running for development](#running-for-development)):

```bash
npm install
npm run dev
```

---

## Using it

The header holds the folder (**Choose folder…**, **Recent folders…**, **Reload**) and, on the right, help (**?** or <kbd>F1</kbd>), the API key and a light/dark theme toggle. Help starts with the version (and the commit it was built from), license and copyright, then walks through each step and lists common problems; the small ⓘ buttons beside headings open it at the matching section.

1. **Open the show's folder** with **Choose folder…** (it starts beside the last folder you opened), or pick it from **Recent folders…**. The files and their current tags show at once, one row per file. **Reload** reads them again after you've changed them in another program, keeping your edits.
2. **Pick a tag source.** Under **Tag Source**, above the table:
   - **Find the show** opens the search in a dialog. **Search on** chooses **etree** (etreedb.org, no key), **setlist.fm** (needs your API key) or **Both**, whose shows are listed together, each marked with its source; the choice is remembered, and without a key it starts on etree. The band and date are filled in when the files' tags or the folder's name give them (`gd85-09-03…` → Grateful Dead, 1985-09-03); otherwise the band starts empty. Nothing is searched until you click **Find shows**. No date browses every year the band played; `1977` or `1977-05` lists that year's or month's shows; `1977-05-08` finds that day's show. One match opens straight away; otherwise click **Open**. If several bands share the name, you pick one. Closing the dialog keeps your search.
   - **The exact recording:** etree numbers each recording (its _shnid_), often found in the folder's or a text file's name (`ph1990-06-05.2453.txt`, `gd1977-11-06.139055.SBD…`). The search shows it (it can't be typed over), and **Look up shnid** opens that recording with the tracks from its own info file. Opening a listed etree show uses the folder's recording when it's one of that show's. Once found, the recording's show is listed first, marked _Your recording_. The source line then reads e.g. _etree · shnid 2453_.
   - **Search options** (remembered, both on by default): **Look for the exact recording first** tries the shnid when you click **Find shows**; the recording found opens as the best match, and the band's shows are still listed behind **Choose another show** (if it isn't found, the search goes by band and date); **If nothing is found, search the other source** tries setlist.fm after etree (only with a key), or etree after setlist.fm.
   - **Open text file** names the most likely setlist text file in the folder (such as an etree.org info file; of several, the one whose track count best fits the files), and clicking it reads that file straight away; with none, it opens a file chooser. **Change source → Choose text file…** picks a different one. The track titles come from its list, and the date, venue and city from its header. See [Setlist text files](docs/setlist-text-files.md).
   - Or **just type over the files' own tags**; no source is needed.

   Once a show or text file is used, the cards fold into one line naming it, with **Line up by titles** (when the files' titles match) and **Change source**. The album title is built as `yyyy-mm-dd Venue - City, State`; if the show's details don't fit, you're asked for one. setlist.fm doesn't know the genre, so the files' shared genre is kept.

3. **Edit what every file shares** in **Shared by every file**: album, artist, album artist, date and genre. A field the rows disagree on shows _Mixed_. Edits wait, marked, until you click **Apply to all rows** (or press <kbd>Enter</kbd>).
4. **Line the tracks up with the files.** Your files stay on the left in folder order; each row's new tags go into the file beside it. Drag tracks (or press ↑/↓ on a handle), insert, duplicate, delete or add rows until each sits beside its file. Any cell can be edited in its row, e.g. one track with a guest artist. A new value that differs from the file's is highlighted, with the current value struck through. **Columns** chooses which fields show and their order (remembered).
5. **Review & write**, in the bar pinned above the player, shows exactly what will be written: each field with how many files it changes, and each file's changes, each with its own tick. **Rename files when writing** and **Or save a text file for Mp3tag instead** are there too.

Click a file's ▶ to listen at any point. The player docked at the bottom has **+30s** to skip crowd noise, **Next file** and **Stop**, and plays the next file when one ends unless you untick **Play next file automatically**.

---

## The setlist.fm API key

The key is optional. Searching setlist.fm needs your own API key, free for non-commercial use: apply at <https://www.setlist.fm/settings/api>. etree searches, text files and typing over the tags work without one.

**Let the app ask.** When a setlist.fm search needs a key and there's none, SetScribe asks for one (it doesn't ask at start), checks it with setlist.fm, and saves it only if it's accepted. It's kept in the app's settings folder (`%APPDATA%\setscribe` on Windows, `~/.config/setscribe` on Linux), encrypted with the system's protection (Windows DPAPI, the macOS Keychain or the Linux keyring; without a keyring, as on WSL, it's saved unencrypted and the dialog says so). The key button at the top changes or removes it, and if setlist.fm later rejects it, you're asked again. The key stays in the main process and never reaches the web page.

**Or set `SETLISTFM_API_KEY`.** When it's set, it's used instead of a saved key: handy for development and Docker. These scripts ask for the key without showing it and set it for your user account:

- **Linux, WSL, macOS:** `scripts/set-api-key.sh` (run it as `. scripts/set-api-key.sh` to set it in the current shell too)
- **Windows:** `scripts\set-api-key.cmd`

For a single run, `SETLISTFM_API_KEY=… npm run dev` works too. A variable set permanently is only seen by programs started afterwards, so open a new terminal (or sign out and back in for the Start menu). WSL doesn't see Windows variables, so set it inside WSL as well. Never commit the key.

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

What ends up in the package: the built `out/` folder, `package.json`, and the runtime `dependencies` (notably `node-taglib-sharp`), inside `resources/app.asar`, plus the ffmpeg binary in `resources/app.asar.unpacked/` (it can't run from inside the archive). The unpacked Linux app is about 365 MB: Electron itself, and about 80 MB of ffmpeg. `npm install` downloads the ffmpeg for the system it runs on, so build each platform's installer from an install on that platform.

**Building for each platform:**

- **Build on the target OS** where you can. macOS `.dmg` files can only be built (and signed) on macOS.
- **Windows installer:** a setup wizard. It asks whether to install for just you (no admin rights needed; default folder `%LOCALAPPDATA%\Programs\setscribe`) or for all users (admin; `C:\Program Files\setscribe`), and lets you change the folder. It adds Start menu and desktop shortcuts and an uninstaller. Settings and recent folders are kept separately in `%APPDATA%\setscribe`, and uninstalling leaves them. The options are in the `nsis` key of package.json.
- **Windows from WSL:** [`scripts/windows-dist.sh`](scripts/windows-dist.sh) pulls, installs and runs `npm run dist` with Windows’ own git and Node.js in a Windows-side clone (`D:\Projects\setscribe`, or set `SETSCRIBE_WIN_DIR`). It builds what that clone pulls, so push first. Cross-building Windows targets on Linux requires Wine.
- **Publishing:** releases are immutable once published (their tag and files can never change, and a deleted release’s tag can’t be reused), so a fixed build needs a new version. Create the release as a draft, attach the installer with no spaces in its name, then publish: `gh release create v0.5.2 SetScribe-Setup-0.5.2.exe --draft --generate-notes`, then `gh release edit v0.5.2 --draft=false`. The [project page](https://ssak.github.io/setscribe/) (`site/`, deployed by `.github/workflows/pages.yml` when it changes on main) links to the newest release’s `.exe` on its own.
- **Download counts:** GitHub keeps only a running total per file, so [`.github/workflows/download-stats.yml`](.github/workflows/download-stats.yml) records the totals every night (just after midnight UTC) on the [`download-stats` branch](https://github.com/ssak/setscribe/tree/download-stats): its README shows downloads per release per day for the last 30 days, and `downloads.csv` holds the whole history. Run it by hand from the Actions tab to record today so far. GitHub pauses scheduled workflows after 60 days without commits to the repository; re-enable it from the Actions tab if so.
- **App icon:** [`packaging/icon.png`](packaging/icon.png) (1024 px, rendered from [`icon.svg`](packaging/icon.svg) by `npm run icon`); electron-builder makes the Windows and macOS icons from it. `directories.buildResources` points at `packaging/`.
- **Unsigned builds:** builds are unsigned, so Windows SmartScreen and macOS Gatekeeper will warn. Signing needs a code-signing certificate configured in electron-builder.
- **Metadata:** `author` and `license` are set in `package.json`; a fuller `description` would help Linux `.deb`/`.rpm` targets.

To search setlist.fm, the packaged app needs a key: saved in the app or set in `SETLISTFM_API_KEY` (see above). etree searches need none.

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

- **API key (for setlist.fm searches):** export `SETLISTFM_API_KEY` first (or run `scripts/set-api-key.sh` once and open a new terminal). The run script passes it into the container by name, so the key isn't on the command line or in the image.
- **Your files stay yours:** the container runs as your user and group id, so tagged files keep their owner.
- **Settings and recent folders** persist in the `setscribe-config` volume. Remove it with `docker volume rm setscribe-config`. If you used the app under an earlier name (setsage, setwise or setlistapp), copy the old volume once, e.g. `docker run --rm -v setsage-config:/from -v setscribe-config:/to alpine cp -a /from/. /to/`.
- **WSLg** is detected automatically: the script mounts `/mnt/wslg` and `/tmp/.X11-unix` for the display and sound.
- **X11 on Linux:** allow the container to connect once per session with `xhost +SI:localuser:$(id -un)`. Sound works when PulseAudio (or PipeWire's Pulse server) is running for your user.
- **Sandbox:** Chromium's own sandbox needs kernel privileges Docker doesn't grant, so the container runs Electron with `--no-sandbox`. The container is the isolation boundary instead. The page still runs with context isolation and a locked-down preload bridge.

Files: [`packaging/docker/Dockerfile`](packaging/docker/Dockerfile), [`packaging/docker/Dockerfile.dockerignore`](packaging/docker/Dockerfile.dockerignore) (keeps `node_modules`, builds, `.git` and any `env.sh`/`.env` files out of the build context, so help shows no commit id in a Docker build; BuildKit reads it because it sits beside the Dockerfile), [`packaging/docker/entrypoint.sh`](packaging/docker/entrypoint.sh), [`scripts/docker-build.sh`](scripts/docker-build.sh), [`scripts/docker-run.sh`](scripts/docker-run.sh).

---

## Server deployment

**There is no server to deploy.** This is a desktop application:

- **Nothing listens on a port.** There's no web server or backend service.
- **etreedb.org and setlist.fm are called directly** from the user's machine, from the Electron main process.
- **Audio files are read and written locally,** wherever the app runs.

What _can_ run on a server:

- **Building installers on a build server or CI:** the [CI workflow](.github/workflows/ci.yml) already typechecks, lints, tests and builds every pull request; for installers, run `npm ci && npm test && npm run dist` on runners for each OS (Windows, macOS, Linux), keeping the files under `dist/` as build artifacts. The tests don't need network access or an API key.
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

There are about 1,260 Vitest unit tests. `npm run coverage` reports coverage and fails below 95% of lines, functions, statements or branches.

- **Shared logic and the main process** run in Node. The audio tests build small but valid FLAC, MP3, ADTS-AAC and M4A files (AAC and ALAC, with the movie header first or last, 64-bit offsets, and existing tags). They write to them, read the tags back, and check that the audio bytes and chunk offsets are intact and that failures leave files unchanged.
- **Electron** (dialogs, IPC, `net.fetch`) is mocked, and the setlist.fm and etree clients take their fetch function as an option, so tests need no network or API key.
- **React components** run in jsdom with Testing Library, against a mocked `window.api`. CSS Modules are applied with unscoped class names, so tests can check state classes such as `changed` or `unpaired`.

Tests sit next to the code they cover (`*.test.ts` / `*.test.tsx`). Shared helpers live in `src/main/test-utils/` and `src/renderer/src/test-utils/`.

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the typecheck, lint, tests with coverage and the build on every pull request and on pushes to `main`.

---

## License

Copyright © 2026 Steve Sak. SetScribe is free software under the GNU General Public License v3 or later; see [LICENSE](LICENSE). It comes with no warranty.

- **Dependencies keep their own licenses.** [node-taglib-sharp](https://github.com/benrr101/node-taglib-sharp) is LGPL-2.1-or-later; the bundled ffmpeg build is GPL-3.0-or-later, like SetScribe; Electron, zod and the other packages are MIT-style. Electron-builder includes their notices in the packaged app.
- **setlist.fm's API terms apply separately.** The API is free for non-commercial use with your own key (see [The setlist.fm API key](#the-setlistfm-api-key)); the code's license doesn't change that.
