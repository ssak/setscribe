// The audio folders opened recently, kept in a small JSON file so they're
// remembered between runs (the system folder dialog's own "Recent" list
// doesn't include folders on every platform, e.g. Linux/WSL).

import { constants, copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/** How many folders are remembered. */
export const MAX_RECENT = 10

/**
 * Checks that a path is a folder that still exists.
 *
 * @param path - Absolute path.
 * @returns True if it's an existing folder.
 */
async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/**
 * Copies a file kept by an earlier version of the app (under an earlier name,
 * so in a user-data folder of that name) to where it's kept now. Does nothing
 * if the new file already exists or the old one doesn't.
 *
 * @param file - Where the file is kept now.
 * @param legacyFile - Where the earlier version kept it.
 */
export async function copyLegacyFile(file: string, legacyFile: string): Promise<void> {
  try {
    await mkdir(dirname(file), { recursive: true })
    await copyFile(legacyFile, file, constants.COPYFILE_EXCL)
  } catch {
    // Already copied, nothing to copy, or not possible: start from what's there.
  }
}

/**
 * Recently opened folders, newest first. With no file it only remembers them
 * while the app runs.
 */
export class RecentFolders {
  /** The list, newest first; null until the file has been read. */
  private folders: string[] | null = null

  /**
   * @param file - Where to keep the list (JSON), or null to keep it in memory only.
   */
  constructor(private readonly file: string | null) {}

  /**
   * Loads the saved list once; a missing or damaged file counts as empty.
   *
   * @returns The remembered folders, newest first.
   */
  private async load(): Promise<string[]> {
    if (this.folders) return this.folders
    let saved: unknown = []
    if (this.file) {
      try {
        saved = JSON.parse(await readFile(this.file, 'utf8'))
      } catch {
        saved = []
      }
    }
    this.folders = Array.isArray(saved)
      ? saved
          .filter((folder): folder is string => typeof folder === 'string' && folder !== '')
          .slice(0, MAX_RECENT)
      : []
    return this.folders
  }

  /**
   * Lists the remembered folders that still exist.
   *
   * @returns Folder paths, newest first.
   */
  async list(): Promise<string[]> {
    const folders = await this.load()
    const stillExists = await Promise.all(folders.map(isFolder))
    return folders.filter((_folder, index) => stillExists[index])
  }

  /**
   * Checks a folder against the list.
   *
   * @param folder - Absolute path.
   * @returns 'listed' if it was opened recently and still exists, 'gone' if
   * it was opened recently but no longer exists, 'unknown' if it isn't in the list.
   */
  async status(folder: string): Promise<'listed' | 'gone' | 'unknown'> {
    if (!(await this.load()).includes(folder)) return 'unknown'
    return (await isFolder(folder)) ? 'listed' : 'gone'
  }

  /**
   * Moves a folder to the top of the list (adding it if new) and saves the
   * list. Saving is best-effort: a failure only means it isn't remembered.
   *
   * @param folder - Absolute path of the folder just opened.
   * @returns Resolves when the list is saved (or saving has failed).
   */
  async add(folder: string): Promise<void> {
    const folders = await this.load()
    this.folders = [folder, ...folders.filter((other) => other !== folder)].slice(0, MAX_RECENT)
    if (!this.file) return
    try {
      await mkdir(dirname(this.file), { recursive: true })
      const temp = `${this.file}.tmp`
      await writeFile(temp, JSON.stringify(this.folders, null, 2))
      await rename(temp, this.file)
    } catch (err) {
      console.warn('Could not save the recent folders list:', err)
    }
  }
}
