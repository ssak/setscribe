// The main process's entry point: creates the window, the services behind the
// IPC channels, and the player's file protocol, and asks before closing while
// files are being converted.

import { dirname, join } from 'node:path'
import { app, BrowserWindow, dialog, protocol, safeStorage, screen, session, shell } from 'electron'
import icon from '../../packaging/icon.png?asset'
import { KEY_NEEDED } from '../shared/ipc'
import type { KeyNeededReason } from '../shared/types'
import { ApiKeyStore, storeKeyOptions, systemCrypto, verifyApiKey } from './api-key'
import { AudioFolderSession } from './audio-folder'
import { OutputFolderStore } from './output-folder'
import { copyLegacyFile, RecentFolders } from './recent-folders'
import { registerIpcHandlers } from './ipc'
import { EtreeService } from './etree'
import { SetlistClient, SetlistService } from './setlistfm'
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
 * The window's size when it opens: wide and tall enough for "Review changes"
 * to show every tag column and ten tracks without scrolling (beside the
 * folder sidebar), measured with a typical show. Kept within the screen.
 */
export const WINDOW_SIZE = { width: 2360, height: 900 }

/**
 * Fits the opening size within the screen's work area (the screen less
 * taskbars and docks).
 *
 * @param workArea - The work area's size.
 * @param workArea.width - Its width in pixels.
 * @param workArea.height - Its height in pixels.
 * @returns The window's width and height.
 */
export function initialWindowSize(workArea: { width: number; height: number }): {
  width: number
  height: number
} {
  return {
    width: Math.min(WINDOW_SIZE.width, workArea.width),
    height: Math.min(WINDOW_SIZE.height, workArea.height)
  }
}

/**
 * Creates the app window: {@link WINDOW_SIZE}, or the whole screen if it's
 * smaller (minimum 640×480), context-isolated, with
 * the preload bridge. It's shown once ready; links open in the system browser
 * (web links only); in development it loads the Vite dev server, otherwise the
 * built page. Closing it while files are being converted (or a CD ripped)
 * asks first.
 *
 * @param folders - The folder session, to know whether a rip is running.
 */
function createWindow(folders: AudioFolderSession): void {
  const win = new BrowserWindow({
    // The screen the pointer is on, where the window will open.
    ...initialWindowSize(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workAreaSize),
    // Linux takes the window's icon from here; Windows and macOS from the app.
    ...(process.platform === 'linux' ? { icon } : {}),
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
  guardClose(win, folders)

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
 * Asks whether to close the window while files are being converted (a rip
 * runs in the background, so it may be forgotten).
 *
 * @param win - The window being closed.
 * @returns True if the user chose to quit anyway.
 */
export function askToQuit(win: BrowserWindow): boolean {
  const choice = dialog.showMessageBoxSync(win, {
    type: 'warning',
    message: 'Files are still being ripped or converted. Quit anyway?',
    detail: 'The file being converted is discarded; those already done are kept.',
    buttons: ['Keep going', 'Quit'],
    defaultId: 0,
    cancelId: 0
  })
  return choice === 1
}

/**
 * Keeps the window open while files are being converted, unless the user
 * chooses to quit: then the conversion is cancelled, and the window closes
 * once it has stopped.
 *
 * @param win - The window.
 * @param folders - The folder session.
 */
export function guardClose(win: BrowserWindow, folders: AudioFolderSession): void {
  win.on('close', (event) => {
    if (!folders.isConverting()) return
    event.preventDefault()
    if (!askToQuit(win)) return
    void folders.stopConverting().then(() => {
      if (!win.isDestroyed()) win.destroy()
    })
  })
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
    const extension =
      extensions.getAllExtensions().find((loaded) => loaded.id === REACT_DEVELOPER_TOOLS.id) ??
      (await extensions.loadExtension(await downloadChromeExtension(REACT_DEVELOPER_TOOLS.id), {
        allowFileAccess: true
      }))
    console.log(`Loaded DevTools extension: ${extension.name}`)
  } catch (err) {
    console.warn('Could not load React DevTools:', err)
  }
}

/**
 * Asks every open window for a setlist.fm API key.
 *
 * @param reason - There's no key, or setlist.fm rejected the saved one.
 */
export function askForKey(reason: KeyNeededReason): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(KEY_NEEDED, reason)
}

/**
 * Checks a key the user entered with setlist.fm, using a client of its own.
 *
 * @param key - The key to check.
 * @returns Resolves if setlist.fm accepted it.
 * @throws setlist.fm's rejection, or why it couldn't be asked.
 */
export function verifyKey(key: string): Promise<void> {
  return verifyApiKey(
    new SetlistClient({
      apiKey: () => key,
      keyRejected: () => 'Check you copied the whole key.'
    })
  )
}

// The player's URL scheme must be registered before the app is ready.
protocol.registerSchemesAsPrivileged([TRACK_SCHEME_PRIVILEGES])

app.whenReady().then(async () => {
  // Windows shows notifications (a finished rip) only for an app with an id.
  if (process.platform === 'win32') app.setAppUserModelId('com.setscribe.app')
  const userData = app.getPath('userData')
  const recentFile = join(userData, 'recent-folders.json')
  // Keep the recent-folder list from the app's earlier names, newest first
  // (only the first one found is copied).
  for (const name of LEGACY_NAMES) {
    await copyLegacyFile(recentFile, join(dirname(userData), name, 'recent-folders.json'))
  }
  const folders = new AudioFolderSession(
    new RecentFolders(recentFile),
    undefined,
    undefined,
    new OutputFolderStore(join(userData, 'output-folder.json'))
  )
  const keys = new ApiKeyStore(
    join(userData, 'api-key.json'),
    systemCrypto(safeStorage, process.platform)
  )
  await keys.load()
  const setlist = new SetlistService(new SetlistClient(storeKeyOptions(keys, askForKey)))
  registerIpcHandlers({ setlist, etree: new EtreeService(), folders, keys, verifyKey })
  registerTrackProtocol(folders)

  await installDevTools()

  createWindow(folders)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(folders)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
