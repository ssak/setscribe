import { join } from 'node:path'
import { app, BrowserWindow, shell } from 'electron'
import { registerSetlistHandlers } from './exports'

export function isExternalWebUrl(url: string): boolean {
  try {
    return ['http:', 'https:', 'mailto:'].includes(new URL(url).protocol)
  } catch {
    return false
  }
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 640,
    minHeight: 480,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: false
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

// Load React DevTools into Electron's Chromium in development only.
async function installDevTools(): Promise<void> {
  if (app.isPackaged) return
  try {
    const { installExtension, REACT_DEVELOPER_TOOLS } = await import('electron-devtools-installer')
    const ext = await installExtension(REACT_DEVELOPER_TOOLS, {
      loadExtensionOptions: { allowFileAccess: true }
    })
    console.log(`Loaded DevTools extension: ${ext.name}`)
  } catch (err) {
    console.warn('Could not load React DevTools:', err)
  }
}

app.whenReady().then(async () => {
  registerSetlistHandlers()

  await installDevTools()

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
