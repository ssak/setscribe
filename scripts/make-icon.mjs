// Renders packaging/icon.svg to packaging/icon.png (1024×1024, transparent corners),
// the image electron-builder makes the Windows, macOS and Linux icons from.
// Electron draws it, so no image tools need installing:
//   npm run icon

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'

const SIZE = 1024
const dir = join(import.meta.dirname, '..', 'packaging')

app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.disableHardwareAcceleration()

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    show: false,
    transparent: true,
    frame: false,
    useContentSize: true,
    webPreferences: { offscreen: true }
  })
  const svg = readFileSync(join(dir, 'icon.svg'), 'utf8')
  const html = `<html><body style="margin:0;background:transparent">${svg}</body></html>`
  await win.loadURL(`data:text/html;base64,${Buffer.from(html).toString('base64')}`)
  // Give the blur filter a frame to draw.
  await new Promise((resolve) => setTimeout(resolve, 300))
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: SIZE, height: SIZE })
  const { width, height } = image.getSize()
  if (width !== SIZE || height !== SIZE)
    throw new Error(`Rendered ${width}×${height}, not ${SIZE}×${SIZE}`)
  writeFileSync(join(dir, 'icon.png'), image.toPNG())
  console.log(`Wrote packaging/icon.png (${width}×${height})`)
  app.quit()
})
