// Where files converted from a read-only folder (a CD) are saved, kept in a
// small JSON file so it's remembered between runs.

import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * The folder converted files are saved in when the folder they come from
 * can't be written to. With no file it's only remembered while the app runs.
 */
export class OutputFolderStore {
  /** The remembered folder: undefined until the file has been read, null if there's none. */
  private folder: string | null | undefined = undefined

  /**
   * @param file - Where to keep it (JSON), or null to keep it in memory only.
   */
  constructor(private readonly file: string | null) {}

  /**
   * Gives the remembered folder, if it still exists. A missing or damaged
   * file counts as none.
   *
   * @returns The folder's absolute path, or null.
   */
  async get(): Promise<string | null> {
    if (this.folder === undefined) {
      this.folder = null
      if (this.file) {
        try {
          const saved: unknown = JSON.parse(await readFile(this.file, 'utf8'))
          if (typeof saved === 'string' && saved !== '') this.folder = saved
        } catch {
          // Nothing remembered yet.
        }
      }
    }
    if (!this.folder) return null
    const isFolder = await stat(this.folder).then(
      (stats) => stats.isDirectory(),
      () => false
    )
    return isFolder ? this.folder : null
  }

  /**
   * Remembers a folder. Saving is best-effort: a failure only means it isn't
   * remembered next time.
   *
   * @param folder - Absolute path.
   * @returns Resolves when it's saved (or saving has failed).
   */
  async set(folder: string): Promise<void> {
    this.folder = folder
    if (!this.file) return
    try {
      await mkdir(dirname(this.file), { recursive: true })
      const temp = `${this.file}.tmp`
      await writeFile(temp, JSON.stringify(folder))
      await rename(temp, this.file)
    } catch (err) {
      console.warn('Could not save the output folder:', err)
    }
  }
}
