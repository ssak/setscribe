// The version and commit the app shows in its help, baked into the renderer at
// build time (Vite `define`), for both electron-vite and Vitest.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

/**
 * Gets the short id of the commit being built, if this is a git checkout.
 *
 * @returns The id, or an empty string without git (e.g. a Docker build).
 */
function commitId() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim()
  } catch {
    return ''
  }
}

/**
 * The constants to define in the renderer: `__APP_VERSION__` (from
 * package.json) and `__APP_COMMIT__`.
 *
 * @returns {Record<string, string>} Vite `define` entries.
 */
export function buildDefines() {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  return {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commitId())
  }
}
