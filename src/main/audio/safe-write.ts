// Replace a file without ever leaving it half-written: build the new version
// as a temp file in the same folder, then rename it over the original.

import { randomBytes } from 'node:crypto'
import { chmod, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/**
 * Replaces a file without ever leaving it half-written. `fill` builds the new
 * version as a hidden temp file in the same folder (and may check it); the temp
 * file then gets the original's permissions and is renamed over the original.
 * If anything fails, the temp file is removed and the original is untouched.
 *
 * @param path - The file to replace. It must exist.
 * @param fill - Creates the new file at the temp path it's given; throw to abandon the write.
 * @returns Resolves once the original has been replaced.
 * @throws Whatever `fill`, the permission copy or the rename throws (the original is then unchanged).
 */
export async function replaceViaTemp(
  path: string,
  fill: (tempPath: string) => Promise<void>
): Promise<void> {
  const original = await stat(path)
  const tempPath = join(dirname(path), `.${basename(path)}.${randomBytes(4).toString('hex')}.tmp`)
  try {
    await fill(tempPath)
    await chmod(tempPath, original.mode)
    await rename(tempPath, path)
  } catch (err) {
    await rm(tempPath, { force: true })
    throw err
  }
}
