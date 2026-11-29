import { dirname, join } from 'node:path'
import { app, BrowserWindow, protocol, session, shell } from 'electron'
import { AudioFolderSession } from './audio-folder'
import { copyLegacyFile, RecentFolders } from './recent-folders'
import { registerIpcHandlers } from './ipc'
import { SetlistService } from './setlistfm'
import { registerTrackProtocol, TRACK_SCHEME_PRIVILEGES } from './track-protocol'

/** The app's earlier names, newest first; each named its user-data folder. */
const LEGACY_NAMES = ['setsage', 'setwise', 'setlistapp']

/**
 * Decides whether a link may be handed to the system's browser.
 *
 * @param url - The link the page tried to open.
 * @returns True only for http, https and mailto links; false for other schemes and invalid URLs.
 */
export function isExternalWebUrl(url: string): boolean {
  try {
    return ['http:', 'https:', 'mailto:'].includes(new URL(url).protocol)
  } catch {
    return false
  }
}

/**
 * Creates the app window: 1100×760 (minimum 640×480), context-isolated, with
 * the preload bridge. It's shown once ready; links open in the system browser
 * (web links only); in development it loads the Vite dev server, otherwise the
 * built page.
 */
function createWindow(): void {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 640,
    minHeight: 480,
    // Shown only once the page has drawn (see ready-to-show), so the theme
    // appears without a white flash. No backgroundColor: on Wayland (e.g.
    // WSLg) an opaque one covers the frame's resize edges, leaving only the
    // bottom-right corner to resize from.
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true
    }
  })

  win.on('ready-to-show', () => win.show())

  // Open web links in the default browser, never inside the app. Other
  // schemes (file:, custom protocol handlers…) are ignored.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalWebUrl(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  // electron-vite sets ELECTRON_RENDERER_URL in dev for HMR.
  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

/**
 * Loads React DevTools into Electron's Chromium, in development only: it's
 * downloaded once (by electron-devtools-installer) and loaded through
 * `session.extensions` (the installer's own loader uses the deprecated
 * `session.loadExtension`, which warns on every start). A failure (e.g.
 * offline) is logged and otherwise ignored.
 *
 * @returns Resolves once the extension is loaded, skipped or has failed.
 */
async function installDevTools(): Promise<void> {
  if (app.isPackaged) return
  try {
    const { REACT_DEVELOPER_TOOLS } = await import('electron-devtools-installer')
    const { downloadChromeExtension } =
      await import('electron-devtools-installer/dist/downloadChromeExtension')
    const { extensions } = session.defaultSession
    const ext =
      extensions.getAllExtensions().find((e) => e.id === REACT_DEVELOPER_TOOLS.id) ??
      (await extensions.loadExtension(await downloadChromeExtension(REACT_DEVELOPER_TOOLS.id), {
        allowFileAccess: true
      }))
    console.log(`Loaded DevTools extension: ${ext.name}`)
  } catch (err) {
    console.warn('Could not load React DevTools:', err)
  }
}

// The player's URL scheme must be registered before the app is ready.
protocol.registerSchemesAsPrivileged([TRACK_SCHEME_PRIVILEGES])

app.whenReady().then(async () => {
  const userData = app.getPath('userData')
  const recentFile = join(userData, 'recent-folders.json')
  // Keep the recent-folder list from the app's earlier names, newest first
  // (only the first one found is copied).
  for (const name of LEGACY_NAMES) {
    await copyLegacyFile(recentFile, join(dirname(userData), name, 'recent-folders.json'))
  }
  const folders = new AudioFolderSession(new RecentFolders(recentFile))
  registerIpcHandlers({ setlist: new SetlistService(), folders })
  registerTrackProtocol(folders)

  await installDevTools()

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
