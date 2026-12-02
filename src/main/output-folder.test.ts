// Tests for remembering where files converted from a CD are saved.

import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { OutputFolderStore } from './output-folder'
import { useTempDir } from './test-utils/temp-dir'

const dir = useTempDir()

describe('OutputFolderStore', () => {
  it('has nothing until a folder is set', async () => {
    expect(await new OutputFolderStore(null).get()).toBeNull()
    expect(await new OutputFolderStore(join(dir.path, 'out.json')).get()).toBeNull()
  })

  it('remembers a folder between runs', async () => {
    const file = join(dir.path, 'cfg', 'out.json')
    await new OutputFolderStore(file).set(dir.path)
    expect(await new OutputFolderStore(file).get()).toBe(dir.path)
  })

  it('keeps it in memory without a file', async () => {
    const store = new OutputFolderStore(null)
    await store.set(dir.path)
    expect(await store.get()).toBe(dir.path)
  })

  it('treats a damaged file as nothing remembered', async () => {
    const file = join(dir.path, 'out.json')
    await writeFile(file, '{not json')
    expect(await new OutputFolderStore(file).get()).toBeNull()
    await writeFile(file, '42')
    expect(await new OutputFolderStore(file).get()).toBeNull()
  })

  it('forgets a folder that no longer exists', async () => {
    const gone = join(dir.path, 'gone')
    await mkdir(gone)
    const store = new OutputFolderStore(null)
    await store.set(gone)
    await rm(gone, { recursive: true })
    expect(await store.get()).toBeNull()
  })

  it('still remembers it for the session when saving fails', async () => {
    const blocker = join(dir.path, 'blocker')
    await writeFile(blocker, '')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const store = new OutputFolderStore(join(blocker, 'out.json'))
    await store.set(dir.path)
    expect(warn).toHaveBeenCalled()
    expect(await store.get()).toBe(dir.path)
    warn.mockRestore()
  })
})
