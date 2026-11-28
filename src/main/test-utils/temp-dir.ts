// A fresh temp folder for each test, removed afterwards.

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach } from 'vitest'

export interface TempDir {
  /** The current test's folder. */
  readonly path: string
  /** Write a file into the folder and return its full path. */
  put(name: string, data: Buffer | string): Promise<string>
}

export function useTempDir(prefix = 'setlistapp-test-'): TempDir {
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
    async put(name, data) {
      const file = join(path, name)
      await writeFile(file, data)
      return file
    }
  }
}
