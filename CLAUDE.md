# SetScribe

Electron 45 + React 19 + TypeScript 6 (electron-vite), tests in Vitest. Tags live-recording folders from etreedb.org, setlist.fm, setlist text files or by hand; converts SHN/APE/WavPack/WAV/AIFF with bundled ffmpeg. Where things live: `docs/project-layout.md`. What to reuse: `docs/components.md` (check it before writing a widget, hook or helper). How it works: `docs/how-it-works.md`.

## Environment (WSL)

- Push with `git -c credential.helper='!gh auth git-credential' push`.
- After any `npm install <pkg>`, run `npx -y npm@12.2.3 install --package-lock-only --ignore-scripts`; npm 11 drops `@emnapi/*` entries and CI's `npm ci` then fails.

## Checks

- `npm run typecheck`, `npm run lint`, `npm run coverage` (fails below 95% of lines, functions, statements or branches).
- Before a PR, also run `npm run build` (CI builds too).
- Affected tests: `npx vitest run <path>`; the full run is `npm run coverage`.
- Format with `./node_modules/.bin/prettier --write <paths>`.

## Workflow

- One branch per change; commit only when asked.
- Check the running app (`.claude/skills/run-app`) only for UI changes or when asked; screenshots are costly. Close it with `node .claude/skills/run-app/cdp.mjs eval "window.close()"`.

## Code conventions

- UI text is plain and short, with typographic quotes (’ “ ”). The in-app help lives in `src/renderer/src/HelpDialog.tsx`.
- Add, move or remove a source file: update `docs/project-layout.md`.
- Tests sit beside the code. Renderer tests use jsdom and `mockApi()` (`src/renderer/src/test-utils/api-mock.ts`); main-process tests use temp folders (`useTempDir`) and real ffmpeg on generated fixtures (`src/main/test-utils/`).
- Big suites are split by feature and share setup through harnesses: `src/main/test-utils/ipc-harness.ts` (import it first: it mocks Electron) for `src/main/ipc/*.test.ts`, and `src/renderer/src/test-utils/app-harness.tsx` / `editor-harness.tsx` for `App*.test.tsx` / `TagEditor*.test.tsx`. Add tests to the file for their feature.
- IPC: contract in `src/shared/ipc.ts`, argument checks (zod) in `src/main/ipc/schemas.ts`, handlers in `src/main/ipc/index.ts`, bridge in `src/preload/index.ts`. A new channel also needs tests in `src/main/ipc/index.test.ts` (channel list) and `src/preload/index.test.ts` (method list).

## Standing preferences

- Nothing is searched until the user clicks Find shows; the band starts empty (filled only from the folder's tags or name).
- No setlist.fm key prompt at start; etree needs no key.
- Folder picking stays the system dialog (no WSL/Windows picker). Mp3tag row files aren't parsed.
- Only originals that converted are moved, trashed or (under WSL) deleted; nothing is ever replaced.
