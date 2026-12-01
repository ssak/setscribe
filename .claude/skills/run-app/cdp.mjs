// Drives the running app over the DevTools protocol: eval JS, take screenshots.
import { writeFileSync } from 'node:fs'
const [cmd, arg] = process.argv.slice(2)
const targets = await (await fetch('http://127.0.0.1:9333/json')).json()
const page = targets.find((t) => t.type === 'page' && !t.url.startsWith('devtools'))
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0
const call = (method, params = {}) =>
  new Promise((resolve) => {
    const my = ++id
    ws.addEventListener('message', function on(e) {
      const msg = JSON.parse(e.data)
      if (msg.id === my) {
        ws.removeEventListener('message', on)
        resolve(msg.result)
      }
    })
    ws.send(JSON.stringify({ id: my, method, params }))
  })
if (cmd === 'eval') {
  const r = await call('Runtime.evaluate', {
    expression: arg,
    awaitPromise: true,
    returnByValue: true
  })
  console.log(JSON.stringify(r.result?.value ?? r))
} else if (cmd === 'shot') {
  const r = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  writeFileSync(arg, Buffer.from(r.data, 'base64'))
  console.log('saved', arg)
}
ws.close()
