import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { makeFlac } from './test-utils/flac-fixture'
import { useTempDir } from './test-utils/temp-dir'

const showOpenDialog = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ app: { addRecentDocument: vi.fn() }, dialog: { showOpenDialog } }))

const { AudioFolderSession } = await import('./audio-folder')
const dir = useTempDir()

describe('AudioFolderSession.trackPath', () => {
  it('serves nothing before a folder is picked', async () => {
    expect(await new AudioFolderSession().trackPath('a.flac')).toBeNull()
  })

  it('serves only audio files directly in the picked folder', async () => {
    await dir.put('a.flac', makeFlac().file)
    await dir.put('cover.jpg', 'jpg')
    await dir.put('.hidden.flac', makeFlac().file)
    await mkdir(join(dir.path, 'sub'))
    await dir.put('sub/b.flac', makeFlac().file)
    const session = new AudioFolderSession()
    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir.path] })
    await session.pick(null)

    expect(await session.trackPath('a.flac')).toBe(join(dir.path, 'a.flac'))
    for (const name of ['cover.jpg', '.hidden.flac', 'sub/b.flac', '../a.flac', 'missing.flac']) {
      expect(await session.trackPath(name)).toBeNull()
    }
  })

  it('serves nothing if the folder has gone', async () => {
    const session = new AudioFolderSession()
    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [join(dir.path, 'gone')] })
    await session.pick(null).catch(() => {})
    expect(await session.trackPath('a.flac')).toBeNull()
  })
})
