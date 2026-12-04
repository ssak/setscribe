# SetScribe

Electron 45 + React 19 + TypeScript 6 (electron-vite), tests in Vitest. Tags live-recording folders from etreedb.org, setlist.fm, setlist text files or by hand; converts SHN/APE/WavPack/WAV/AIFF with bundled ffmpeg. Where things live: `docs/project-layout.md`. How it works: `docs/how-it-works.md`.

## Environment (WSL)

- `node` sometimes isn't on PATH in non-interactive shells: prefix with `export PATH="$HOME/.nvm/versions/node/v26.14.0/bin:$PATH"`. `npx` can pick a Windows binary; use `./node_modules/.bin/<tool>` if so.
- Push with `git -c credential.helper='!gh auth git-credential' push`.
- After any `npm install <pkg>`, run `npx -y npm@12.2.3 install --package-lock-only --ignore-scripts`; npm 11 drops `@emnapi/*` entries and CI's `npm ci` then fails.

## Checks

- `npm run typecheck`, `npm run lint`, `npm run coverage` (fails below 95% of lines, functions, statements or branches).
- Before a PR, also run `npm run build` (CI builds too).
- While working, run only the affected tests: `npx vitest run <path>`; run the full coverage once at the end.
- Format with `./node_modules/.bin/prettier --write <paths>`.

## Workflow

- One branch per change; commit only when asked.
- "Commit and merge" = commit (message ends with the Co-Authored-By line), push, `gh pr create`, wait for CI (`gh pr checks --watch`), `gh pr merge --rebase`, then `git checkout main && git pull --ff-only`. Use "Closes #N" for issues.
- Ask before large structural changes. Plan first for features.
- Check the running app (`.claude/skills/run-app`) only for UI changes or when asked; screenshots are costly. Close it with `node .claude/skills/run-app/cdp.mjs eval "window.close()"`; never kill Electron by name or `pkill -f` (VS Code is Electron too).

## Code conventions

- Every function has a JSDoc comment; files start with a short comment saying what they're for.
- UI text is plain and short, with typographic quotes (’ “ ”). Keep the help (`src/renderer/src/HelpDialog.tsx`), README and `docs/` in step with UI changes.
- Add, move or remove a source file: update `docs/project-layout.md`.
- Tests sit beside the code. Renderer tests use jsdom and `mockApi()` (`src/renderer/src/test-utils/api-mock.ts`); main-process tests use temp folders (`useTempDir`) and real ffmpeg on generated fixtures (`src/main/test-utils/`).
- Big suites are split by feature and share setup through harnesses: `src/main/test-utils/ipc-harness.ts` (import it first: it mocks Electron) for `src/main/ipc/*.test.ts`, and `src/renderer/src/test-utils/app-harness.tsx` / `editor-harness.tsx` for `App*.test.tsx` / `TagEditor*.test.tsx`. Add tests to the file for their feature.
- IPC: contract in `src/shared/ipc.ts`, argument checks (zod) in `src/main/ipc/schemas.ts`, handlers in `src/main/ipc/index.ts`, bridge in `src/preload/index.ts`. A new channel also needs tests in `src/main/ipc/index.test.ts` (channel list) and `src/preload/index.test.ts` (method list).

## Standing preferences

- Nothing is searched until the user clicks Find shows; the band starts empty (filled only from the folder's tags or name).
- No setlist.fm key prompt at start; etree needs no key.
- Folder picking stays the system dialog (no WSL/Windows picker). Mp3tag row files aren't parsed.
- Only originals that converted are moved, trashed or (under WSL) deleted; nothing is ever replaced.
