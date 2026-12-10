# Shared components

Check here before writing a widget, hook or helper. This lists what to reuse inside the app; where every file lives is in [project-layout.md](project-layout.md). Paths are from `src/`. Add a line when something gets a second user.

## UI (`renderer/src/`)

- **`Modal`** (`Modal.tsx`): any dialog; render it only while open. The exception is `finder/FinderDialog.tsx`, which stays mounted to keep its search.
- **`HelpTip`** (`HelpTip.tsx`): the (i) button beside anything that has a help section; topics are `HELP_TOPICS` in `help.ts`. Use `useHelp()` to open help from code.
- **`ProblemsNote`** (`editor/ProblemsNote.tsx`): what must be fixed in the album before writing or exporting.
- **`FileSummary`** (`editor/FileSummary.tsx`): a folder file with its ▶ button.
- **`TriStateCheckbox`** (`editor/TriStateCheckbox.tsx`): a checkbox for a group that can be partly ticked.
- **`ShowList`** (`finder/ShowList.tsx`): any list of shows with Open buttons.
- **Icons** (`icons.tsx`): add new SVG icons here, not inline.

## Global styles (`renderer/src/index.css`)

Use these before adding to a `.module.css`; colours come from the theme variables in `:root`, never literals.

- Text: `.hint`, `.muted`, `.small`, `.ok`, `.error`, `.notice`, `.warning`, `.path`, `.num`, `.nowrap`, `.visually-hidden`.
- Layout: `.panel` and `.panel-title` (a raised section), `.actions` and `.actions.end` (a row of buttons).
- Controls: `button.primary`, `button.icon`, `button.header-control`, `label.checkbox`, `fieldset.plain`, `input.invalid`, `select.invalid`.

## Hooks and renderer helpers (`renderer/src/`)

- **`useStoredState`** (`stored.ts`): a string or boolean setting remembered in localStorage.
- **`useTrackPlayer`** (`player/useTrackPlayer.ts`): all audio playback; there is one `<audio>` element, so don't add another.
- **`useBackgroundConversion`** (`convert/useBackgroundConversion.ts`): work that carries on while other folders are open. `describeProgress` (`convert/RipProgress.tsx`) words its progress.
- **`catalog`, `sourceOf`, `SOURCE_NAMES`** (`finder/catalog.ts`): call etree or setlist.fm without branching on the source. (`editor/SourceBar.tsx` has a different `sourceOf`, for where an open album's tags came from.)
- **`splitPath`** (`folder/FolderBar.tsx`): a folder's name and parent, for either kind of slash (the renderer has no `node:path`).
- **`formatTime`** (`player/PlayerBar.tsx`): seconds as m:ss or h:mm:ss.

## Shared by both sides (`shared/`)

- **`cleanError`** (`errors.ts`): turn anything thrown into a message to show.
- **`plural`, `noun`** (`text.ts`): any count in UI text.
- **`dates.ts`**: reading a typed date (`parseDateQuery`), building and checking one (`dateFromParts`), month names.
- **`tag-fields.ts`**: the list of fields and their labels, reading current values, `renumber`. Never list the fields again elsewhere.
- **`isSafeFileName`** (`file-names.ts`): check any name before creating a file or folder.
- **`audio-match.ts`**: comparing song titles and reading track numbers.
- **`buildAlbumTitle`, `describePlace`** (`album-title.ts`): show titles and places.

## Main process (`main/`)

- **`handle`** (`ipc/handle.ts`): register every IPC handler through it; it checks arguments and returns errors as results.
- **`http.ts`**: every web request: `netFetch`, `fetchWithTimeout`, `statusError`, `readJson`.
- **`Pacer`** (`setlistfm/pacing.ts`): rate-limit an API, user requests first.
- **`replaceViaTemp`** (`audio/safe-write.ts`): rewrite an existing file without ever leaving it half-written.
- **`checkRequestedFiles`** (`requested-files.ts`): check file names from the renderer against the folder's own.
- **`detectFormat`, `listAudioFiles`, `naturalOrder`** (`audio/detect.ts`): never trust the extension; sort file names naturally.
- **`probeAudio`, `exists`, `CancelledError`** (`audio/convert.ts`): ask ffmpeg about a file, check a path, stop on cancel.
- **`isWsl`** (`platform.ts`): behaviour that differs under WSL.

## Tests

- **`mockApi`, `deferred`** (`renderer/src/test-utils/api-mock.ts`): a mock `window.api`; hold a promise open to test in-between states.
- **`app-harness.tsx`, `editor-harness.tsx`** (`renderer/src/test-utils/`): render the whole app or the tag editor.
- **`useTempDir`** (`main/test-utils/temp-dir.ts`): a fresh folder per test.
- **`ipc-harness.ts`** (`main/test-utils/`): IPC tests; import it first.
- **`*-fixture.ts`** (`main/test-utils/`): tiny FLAC, MP3, AAC, MP4, SHN and WAV files, and etree and setlist.fm replies.
