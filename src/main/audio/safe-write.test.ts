import { chmod, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { useTempDir } from '../test-utils/temp-dir'
import { replaceViaTemp } from './safe-write'

// Wrap rename so a test can make the final swap fail.
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return { ...actual, rename: vi.fn(actual.rename) }
})

const dir = useTempDir()

describe('replaceViaTemp', () => {
  it('replaces the file with what was written to the temp path', async () => {
    const path = await dir.put('a.flac', 'old')
    await replaceViaTemp(path, (tmp) => writeFile(tmp, 'new'))
    expect(await readFile(path, 'utf8')).toBe('new')
    expect(await readdir(dir.path)).toEqual(['a.flac'])
  })

  it('creates the temp file hidden, in the same folder', async () => {
    const path = await dir.put('a.flac', 'old')
    let seen = ''
    await replaceViaTemp(path, async (tmp) => {
      seen = tmp
      await writeFile(tmp, 'new')
    })
    expect(seen.startsWith(dir.path)).toBe(true)
    expect(seen).toMatch(/[\\/]\.a\.flac\.[0-9a-f]{8}\.tmp$/)
  })

  it('keeps the original’s permissions', async () => {
    const path = await dir.put('a.flac', 'old')
    await chmod(path, 0o640)
    await replaceViaTemp(path, (tmp) => writeFile(tmp, 'new', { mode: 0o600 }))
    expect((await stat(path)).mode & 0o777).toBe(0o640)
  })

  it('leaves the original untouched and removes the temp file when filling fails', async () => {
    const path = await dir.put('a.flac', 'old')
    await expect(
      replaceViaTemp(path, async (tmp) => {
        await writeFile(tmp, 'half')
        throw new Error('check failed')
      })
    ).rejects.toThrow('check failed')
    expect(await readFile(path, 'utf8')).toBe('old')
    expect(await readdir(dir.path)).toEqual(['a.flac'])
  })

  it('leaves the original untouched when the final swap fails', async () => {
    const path = await dir.put('a.flac', 'old')
    vi.mocked(rename).mockRejectedValueOnce(new Error('EBUSY: file is open in another program'))
    await expect(replaceViaTemp(path, (tmp) => writeFile(tmp, 'new'))).rejects.toThrow(/EBUSY/)
    expect(await readFile(path, 'utf8')).toBe('old')
    expect(await readdir(dir.path)).toEqual(['a.flac'])
  })

  it('rejects a file that does not exist, without calling fill', async () => {
    const fill = vi.fn()
    await expect(replaceViaTemp(`${dir.path}/missing.flac`, fill)).rejects.toThrow(/ENOENT/)
    expect(fill).not.toHaveBeenCalled()
  })
})
