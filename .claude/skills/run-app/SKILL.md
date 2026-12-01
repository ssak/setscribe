---
name: run-app
description: Launch the SetScribe Electron app and screenshot it (optionally after opening a show folder). Use for /run, "run the app", "screenshot the app".
model: haiku
---

# Run SetScribe and screenshot it

One launch, one screenshot unless asked for more. No subagents. No Playwright.
Uses WSLg's display (DISPLAY=:0) and Chrome DevTools over Node's built-in WebSocket.

1. Build: `npm run build` (skip if `out/` is newer than `src/`).
2. Pick a scratch dir `S` (the session scratchpad). Make `$S/ud` and, to open a
   folder without the system dialog, write `$S/ud/recent-folders.json` as
   `["<absolute folder path>"]`.
3. Launch in the background:
   `./node_modules/.bin/electron . --user-data-dir=$S/ud --remote-debugging-port=9333`
   Wait until `curl -s http://127.0.0.1:9333/json` lists a `"type": "page"`.
4. Drive it with `node .claude/skills/run-app/cdp.mjs`:
   - `eval "<js>"` runs JS in the page (returns JSON);
   - `shot <file.png>` saves a screenshot.
     The temp profile has no API key: first click "Not now". To open the folder,
     set the "Recent folders" select to option 1 and dispatch `change`; then wait
     for `table[aria-label=Tracks]`.
5. Read the screenshot. Then close the app with
   `node .claude/skills/run-app/cdp.mjs eval "window.close()"` and confirm with curl
   that port 9333 is gone. Never kill by process name or `pkill -f`: VS Code is
   also Electron, and `-f` patterns match the calling shell.
