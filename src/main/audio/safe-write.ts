// Replace a file without ever leaving it half-written: build the new version
// as a temp file in the same folder, then rename it over the original.

import { randomBytes } from 'node:crypto'
import { chmod, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/**
 * Call `fill` with a temp path next to `path`; it must create the new file
 * there (and may check it). Then the temp file gets the original's
 * permissions and replaces it. If anything fails, the temp file is removed
 * and the original is left exactly as it was.
 */
export async function replaceViaTemp(
  path: string,
  fill: (tmp: string) => Promise<void>
): Promise<void> {
  const original = await stat(path)
  const tmp = join(dirname(path), `.${basename(path)}.${randomBytes(4).toString('hex')}.tmp`)
  try {
    await fill(tmp)
    await chmod(tmp, original.mode)
    await rename(tmp, path)
  } catch (err) {
    await rm(tmp, { force: true })
    throw err
  }
}
