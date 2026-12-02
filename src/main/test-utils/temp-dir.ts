// A fresh temp folder for each test, removed afterwards.

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach } from 'vitest'

export interface TempDir {
  /** The current test's folder. */
  readonly path: string
  /** Write a file into the folder (making any subfolders in its name) and return its full path. */
  put(name: string, data: Buffer | string): Promise<string>
}

/**
 * Gives each test in the file a fresh temp folder, removed after the test.
 * Call it at the top level of a test file.
 *
 * @param prefix - Start of the folder's name.
 * @returns The folder's path (valid inside a test) and a helper to write files into it.
 */
export function useTempDir(prefix = 'setscribe-test-'): TempDir {
  let path = ''
  beforeEach(async () => {
    path = await mkdtemp(join(tmpdir(), prefix))
  })
  afterEach(async () => {
    await rm(path, { recursive: true, force: true })
  })
  return {
    get path() {
      return path
    },
    /**
     * Writes a file into the current test's folder, making any subfolders
     * its name includes.
     *
     * @param name - File name, e.g. "a.flac" or "cd/a.wav".
     * @param data - Contents.
     * @returns The file's full path.
     */
    async put(name, data) {
      const file = join(path, name)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, data)
      return file
    }
  }
}
