import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// ---------------------------------------------------------------------------
// Electron mock: records windows and app event handlers.
// ---------------------------------------------------------------------------

const m = vi.hoisted(() => {
  const windows: FakeWindow[] = []
  const appHandlers = new Map<string, () => void>()

  class FakeWindow {
    static getAllWindows = (): FakeWindow[] => windows
    events = new Map<string, (event?: { preventDefault: () => void }) => void>()
    show = vi.fn()
    destroyed = false
    isDestroyed = (): boolean => this.destroyed
    destroy = vi.fn(() => {
      this.destroyed = true
    })
    loadURL = vi.fn()
    loadFile = vi.fn()
    webContents = { setWindowOpenHandler: vi.fn(), send: vi.fn() }
    constructor(public options: Record<string, unknown>) {
      windows.push(this)
    }
    on(event: string, fn: (event?: { preventDefault: () => void }) => void): void {
      this.events.set(event, fn)
    }
  }

  return {
    windows,
    appHandlers,
    FakeWindow,
    app: {
      isPackaged: false,
      getPath: vi.fn((name: string) => `/fake/${name}`),
      whenReady: vi.fn(() => Promise.resolve()),
      on: vi.fn((event: string, fn: () => void) => appHandlers.set(event, fn)),
      quit: vi.fn(),
      setAppUserModelId: vi.fn()
    },
    showMessageBoxSync: vi.fn(),
    openExternal: vi.fn(),
    screen: {
      getCursorScreenPoint: vi.fn(() => ({ x: 0, y: 0 })),
      getDisplayNearestPoint: vi.fn(() => ({ workAreaSize: { width: 1920, height: 1040 } }))
    },
    register: vi.fn(),
    registerSchemes: vi.fn(),
    handleProtocol: vi.fn(),
    downloadExtension: vi.fn(),
    getAllExtensions: vi.fn(),
    loadExtension: vi.fn(),
    copyLegacyFile: vi.fn(() => Promise.resolve()),
    verifyApiKey: vi.fn(),
    loadKey: vi.fn(),
    safeStorage: {
      isEncryptionAvailable: vi.fn(() => false),
      encryptString: vi.fn(),
      decryptString: vi.fn()
    }
  }
})

vi.mock('electron', () => ({
  app: m.app,
  BrowserWindow: m.FakeWindow,
  shell: { openExternal: m.openExternal },
  dialog: { showMessageBoxSync: m.showMessageBoxSync },
  screen: m.screen,
  safeStorage: m.safeStorage,
  protocol: { registerSchemesAsPrivileged: m.registerSchemes, handle: m.handleProtocol },
  session: {
    defaultSession: {
      extensions: { getAllExtensions: m.getAllExtensions, loadExtension: m.loadExtension }
    }
  }
}))
vi.mock('../../packaging/icon.png?asset', () => ({ default: '/app/packaging/icon.png' }))
vi.mock('./ipc', () => ({ registerIpcHandlers: m.register }))
vi.mock('./recent-folders', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./recent-folders')>()),
  copyLegacyFile: m.copyLegacyFile
}))
vi.mock('./api-key', async (importOriginal) => {
  const real = await importOriginal<typeof import('./api-key')>()
  // No file reading: startup stays as quick as the other (mocked) steps.
  class ApiKeyStore extends real.ApiKeyStore {
    async load(): Promise<void> {
      m.loadKey()
    }
  }
  return { ...real, ApiKeyStore, verifyApiKey: m.verifyApiKey }
})
vi.mock('electron-devtools-installer', () => ({
  REACT_DEVELOPER_TOOLS: { id: 'react-devtools' }
}))
vi.mock('electron-devtools-installer/dist/downloadChromeExtension', () => ({
  downloadChromeExtension: m.downloadExtension
}))

const realPlatform = process.platform

async function start(): Promise<InstanceType<typeof m.FakeWindow>> {
  vi.resetModules()
  await import('./index')
  await vi.waitFor(() => expect(m.windows).toHaveLength(1))
  return m.windows[0]
}

beforeEach(() => {
  m.windows.length = 0
  m.appHandlers.clear()
  m.app.isPackaged = false
  m.register.mockReset()
  m.openExternal.mockReset()
  m.app.quit.mockReset()
  m.app.setAppUserModelId.mockReset()
  m.showMessageBoxSync.mockReset()
  m.getAllExtensions.mockReset().mockReturnValue([])
  m.downloadExtension.mockReset().mockResolvedValue('/fake/extensions/react-devtools')
  m.loadExtension.mockReset().mockResolvedValue({ name: 'React Developer Tools' })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  Object.defineProperty(process, 'platform', { value: realPlatform })
})

// ---------------------------------------------------------------------------

describe('isExternalWebUrl', () => {
  it.each([
    ['https://www.setlist.fm/', true],
    ['http://example.com', true],
    ['mailto:someone@example.com', true],
    ['file:///etc/passwd', false],
    ['javascript:alert(1)', false],
    ['smb://server/share', false],
    ['not a url', false],
    ['', false]
  ])('%j → %s', async (url, expected) => {
    const { isExternalWebUrl } = await import('./index')
    expect(isExternalWebUrl(url)).toBe(expected)
  })
})

describe('API key', () => {
  it('askForKey asks every open window', async () => {
    // Let startup finish (it opens a window), then use fresh ones.
    await start()
    const { askForKey } = await import('./index')
    m.windows.length = 0
    const a = new m.FakeWindow({})
    const b = new m.FakeWindow({})
    askForKey('rejected')
    expect(a.webContents.send).toHaveBeenCalledWith('key:needed', 'rejected')
    expect(b.webContents.send).toHaveBeenCalledWith('key:needed', 'rejected')
  })

  it('verifyKey checks the key with a client of its own', async () => {
    await start()
    const { verifyKey } = await import('./index')
    m.verifyApiKey.mockImplementationOnce(async (client) => {
      const c = client as { apiKey: () => string; keyRejected: () => string }
      expect(c.apiKey()).toBe('abc-123')
      expect(c.keyRejected()).toBe('Check you copied the whole key.')
    })
    await verifyKey('abc-123')
    expect(m.verifyApiKey).toHaveBeenCalledOnce()
  })
})

describe('app startup', () => {
  it('registers the IPC handlers and loads React DevTools before opening the window', async () => {
    await start()
    expect(m.register).toHaveBeenCalledOnce()
    const services = m.register.mock.calls[0][0]
    // Modules are reloaded per test, so compare class names rather than identities.
    expect(services.setlist.constructor.name).toBe('SetlistService')
    expect(services.folders.constructor.name).toBe('AudioFolderSession')
    // A key entered in the app is saved in the user-data folder.
    expect(services.keys.constructor.name).toBe('ApiKeyStore')
    expect(services.keys.file).toBe('/fake/userData/api-key.json')
    expect(m.loadKey).toHaveBeenCalled()
    expect(services.verifyKey).toBeTypeOf('function')
    // Recent folders are remembered in the app's user-data folder.
    expect(services.folders.recent.file).toBe('/fake/userData/recent-folders.json')
    // …after copying over the list saved under the app's old name.
    expect(m.copyLegacyFile.mock.calls).toEqual(
      ['setsage', 'setwise', 'setlistapp'].map((name) => [
        '/fake/userData/recent-folders.json',
        `/fake/${name}/recent-folders.json`
      ])
    )
    expect(m.downloadExtension).toHaveBeenCalledWith('react-devtools')
    expect(m.loadExtension).toHaveBeenCalledWith('/fake/extensions/react-devtools', {
      allowFileAccess: true
    })
    expect(m.register.mock.invocationCallOrder[0]).toBeLessThan(
      m.loadExtension.mock.invocationCallOrder[0]
    )
  })

  it('registers the player’s URL scheme before the app is ready, and serves it once ready', async () => {
    vi.resetModules()
    m.registerSchemes.mockClear()
    m.handleProtocol.mockClear()
    await import('./index')
    expect(m.registerSchemes).toHaveBeenCalledWith([
      expect.objectContaining({
        scheme: 'setscribe-audio',
        privileges: expect.objectContaining({ stream: true, secure: true })
      })
    ])
    await vi.waitFor(() =>
      expect(m.handleProtocol).toHaveBeenCalledWith('setscribe-audio', expect.any(Function))
    )
  })

  it('creates an isolated window with the preload script, shown once ready', async () => {
    const win = await start()
    // As wide as the 1920×1040 work area allows, and tall enough for the review.
    expect(win.options).toMatchObject({
      width: 1920,
      height: 900,
      minWidth: 640,
      minHeight: 480,
      show: false
    })
    // An opaque background hides the resize edges on Wayland (WSLg).
    expect(win.options).not.toHaveProperty('backgroundColor')
    const prefs = win.options.webPreferences as Record<string, unknown>
    expect(prefs.contextIsolation).toBe(true)
    expect(prefs.sandbox).toBe(true)
    expect(String(prefs.preload)).toMatch(/preload[\\/]index\.js$/)
    expect(win.show).not.toHaveBeenCalled()
    win.events.get('ready-to-show')!()
    expect(win.show).toHaveBeenCalledOnce()
  })

  it.each([
    ['linux', '/app/packaging/icon.png'],
    ['win32', undefined],
    ['darwin', undefined]
  ])('gives the window the app icon only on Linux (%s)', async (platform, icon) => {
    // Windows and macOS take the icon from the packaged app instead.
    Object.defineProperty(process, 'platform', { value: platform })
    const win = await start()
    expect(win.options.icon).toBe(icon)
  })

  it('loads the Vite dev server in development', async () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:5173')
    const win = await start()
    expect(win.loadURL).toHaveBeenCalledWith('http://localhost:5173')
    expect(win.loadFile).not.toHaveBeenCalled()
  })

  it('loads the built page when there is no dev server', async () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', '')
    const win = await start()
    expect(win.loadFile).toHaveBeenCalledWith(expect.stringMatching(/renderer[\\/]index\.html$/))
  })

  it('in a packaged app, skips DevTools and ignores a dev server URL', async () => {
    m.app.isPackaged = true
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:5173')
    const win = await start()
    expect(m.loadExtension).not.toHaveBeenCalled()
    expect(win.loadURL).not.toHaveBeenCalled()
    expect(win.loadFile).toHaveBeenCalled()
  })

  it('reuses React DevTools when it is already loaded', async () => {
    m.getAllExtensions.mockReturnValue([{ id: 'react-devtools', name: 'React Developer Tools' }])
    await start()
    await vi.waitFor(() =>
      expect(console.log).toHaveBeenCalledWith('Loaded DevTools extension: React Developer Tools')
    )
    expect(m.downloadExtension).not.toHaveBeenCalled()
    expect(m.loadExtension).not.toHaveBeenCalled()
  })

  it('still opens the window when DevTools fails to load', async () => {
    m.downloadExtension.mockRejectedValueOnce(new Error('offline'))
    await start()
    expect(console.warn).toHaveBeenCalledWith('Could not load React DevTools:', expect.any(Error))
  })
})

describe('links opened from the page', () => {
  it('opens web links in the default browser and never inside the app', async () => {
    const win = await start()
    const handler = win.webContents.setWindowOpenHandler.mock.calls[0][0]
    expect(handler({ url: 'https://www.setlist.fm/' })).toEqual({ action: 'deny' })
    expect(m.openExternal).toHaveBeenCalledWith('https://www.setlist.fm/')
  })

  it('ignores links with other schemes', async () => {
    const win = await start()
    const handler = win.webContents.setWindowOpenHandler.mock.calls[0][0]
    expect(handler({ url: 'file:///C:/Windows/System32/calc.exe' })).toEqual({ action: 'deny' })
    expect(m.openExternal).not.toHaveBeenCalled()
  })
})

describe('app lifecycle', () => {
  it('quits when the last window closes, except on macOS', async () => {
    await start()
    Object.defineProperty(process, 'platform', { value: 'linux' })
    m.appHandlers.get('window-all-closed')!()
    expect(m.app.quit).toHaveBeenCalledOnce()

    Object.defineProperty(process, 'platform', { value: 'darwin' })
    m.appHandlers.get('window-all-closed')!()
    expect(m.app.quit).toHaveBeenCalledOnce()
  })

  it('re-creates a window on activate only when none are open', async () => {
    await start()
    m.appHandlers.get('activate')!()
    expect(m.windows).toHaveLength(1)

    m.windows.length = 0
    m.appHandlers.get('activate')!()
    expect(m.windows).toHaveLength(1)
  })
})

describe('closing while files are being converted', () => {
  /**
   * Starts the app with a conversion running (or not).
   *
   * @param converting - Whether files are being converted.
   * @returns The window, the folder session, and a close event.
   */
  async function startConverting(converting: boolean) {
    const win = await start()
    const { folders } = m.register.mock.calls[0][0]
    vi.spyOn(folders, 'isConverting').mockReturnValue(converting)
    const stop = vi.spyOn(folders, 'stopConverting').mockResolvedValue(undefined)
    return { win, stop, event: { preventDefault: vi.fn() } }
  }

  it('closes without asking when nothing is being converted', async () => {
    const { win, event } = await startConverting(false)
    win.events.get('close')!(event)
    expect(m.showMessageBoxSync).not.toHaveBeenCalled()
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('stays open if the user keeps going', async () => {
    const { win, stop, event } = await startConverting(true)
    m.showMessageBoxSync.mockReturnValueOnce(0)
    win.events.get('close')!(event)
    expect(m.showMessageBoxSync).toHaveBeenCalledWith(
      win,
      expect.objectContaining({
        message: 'Files are still being ripped or converted. Quit anyway?'
      })
    )
    expect(event.preventDefault).toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()
    expect(win.destroy).not.toHaveBeenCalled()
  })

  it('cancels the conversion and closes once it has stopped if the user quits', async () => {
    const { win, stop, event } = await startConverting(true)
    m.showMessageBoxSync.mockReturnValueOnce(1)
    win.events.get('close')!(event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(stop).toHaveBeenCalled()
    await vi.waitFor(() => expect(win.destroy).toHaveBeenCalled())
  })

  it('doesn’t destroy a window that’s already gone', async () => {
    const { win, event } = await startConverting(true)
    m.showMessageBoxSync.mockReturnValueOnce(1)
    win.destroyed = true
    win.events.get('close')!(event)
    await Promise.resolve()
    await Promise.resolve()
    expect(win.destroy).not.toHaveBeenCalled()
  })
})

describe('notifications on Windows', () => {
  it('gives the app its id there, so Windows shows its notifications', async () => {
    Object.defineProperty(process, 'platform', { value: 'win32' })
    await start()
    expect(m.app.setAppUserModelId).toHaveBeenCalledWith('com.setscribe.app')
  })

  it('doesn’t elsewhere', async () => {
    Object.defineProperty(process, 'platform', { value: 'linux' })
    await start()
    expect(m.app.setAppUserModelId).not.toHaveBeenCalled()
  })
})

describe('initialWindowSize', () => {
  it('opens big enough for the review, within the screen', async () => {
    const { initialWindowSize, WINDOW_SIZE } = await import('./index')
    expect(initialWindowSize({ width: 3840, height: 2100 })).toEqual(WINDOW_SIZE)
    expect(initialWindowSize({ width: 1366, height: 728 })).toEqual({ width: 1366, height: 728 })
  })
})
