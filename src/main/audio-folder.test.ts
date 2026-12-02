import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { makeFlac } from './test-utils/flac-fixture'
import { makeShn } from './test-utils/shn-fixture'
import { useTempDir } from './test-utils/temp-dir'

const showOpenDialog = vi.hoisted(() => vi.fn())
// Renames go through the real file system unless a test says otherwise.
const fsRename = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  fsRename.fn.mockImplementation(real.rename)
  return { ...real, rename: fsRename.fn }
})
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

describe('AudioFolderSession.pickSetlist', () => {
  it('needs a folder first', async () => {
    await expect(new AudioFolderSession().pickSetlist(null, null)).rejects.toThrow(
      'Choose the folder first.'
    )
    expect(showOpenDialog).not.toHaveBeenCalled()
  })

  it('opens in the folder with the suggested file selected, and reads the one chosen', async () => {
    await dir.put('a.flac', makeFlac().file)
    const list = await dir.put(
      'gd77.txt',
      'Grateful Dead\n5/8/77\nd1t01 - Minglewood\nd1t02 - Loser'
    )
    const session = new AudioFolderSession()
    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir.path] })
    await session.pick(null)

    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [list] })
    const chosen = await session.pickSetlist(null, 'gd77.txt')
    expect(chosen).toMatchObject({
      name: 'gd77.txt',
      setlist: { date: '1977-05-08', tracks: [{ title: 'Minglewood' }, { title: 'Loser' }] }
    })
    const [options] = showOpenDialog.mock.calls[1]
    expect(options).toMatchObject({
      defaultPath: join(dir.path, 'gd77.txt'),
      properties: ['openFile'],
      filters: [
        { name: 'Text files', extensions: ['txt'] },
        { name: 'All files', extensions: ['*'] }
      ]
    })
  })

  it('selects only a name in the folder, opens in the folder without one, and returns null when cancelled', async () => {
    const session = new AudioFolderSession()
    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir.path] })
    await session.pick(null)

    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    expect(await session.pickSetlist(null, '../../etc/x.txt')).toBeNull()
    expect(showOpenDialog.mock.calls[1][0].defaultPath).toBe(join(dir.path, 'x.txt'))
    await session.pickSetlist(null, null)
    expect(showOpenDialog.mock.calls[2][0].defaultPath).toBe(dir.path)
  })

  it('reads a file too large to be a setlist as listing no tracks', async () => {
    const session = new AudioFolderSession()
    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir.path] })
    await session.pick(null)
    const big = await dir.put('big.txt', `1. Bertha\n2. Loser\n${'x'.repeat(600 * 1024)}`)
    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [big] })
    expect(await session.pickSetlist(null, null)).toEqual({
      name: 'big.txt',
      setlist: { tracks: [] }
    })
  })
})

describe('AudioFolderSession.rename', () => {
  /**
   * Opens the temp folder, with these files in it.
   *
   * @param names - Files to create; each holds its own name.
   * @returns The session.
   */
  async function open(...names: string[]): Promise<InstanceType<typeof AudioFolderSession>> {
    for (const name of names) await dir.put(name, name)
    const session = new AudioFolderSession()
    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir.path] })
    await session.pick(null)
    return session
  }

  const contentOf = (name: string): Promise<string> => readFile(join(dir.path, name), 'utf8')
  const listing = async (): Promise<string[]> => (await readdir(dir.path)).sort()

  it('renames files, and can swap names between them', async () => {
    const session = await open('a.flac', 'b.flac', 'c.mp3')
    const results = await session.rename({
      folder: dir.path,
      files: [
        { from: 'a.flac', to: 'b.flac' },
        { from: 'b.flac', to: 'a.flac' },
        { from: 'c.mp3', to: '03 Grateful Dead Loser.mp3' }
      ]
    })
    expect(results.every((r) => r.ok)).toBe(true)
    expect(await contentOf('b.flac')).toBe('a.flac')
    expect(await contentOf('a.flac')).toBe('b.flac')
    expect(await contentOf('03 Grateful Dead Loser.mp3')).toBe('c.mp3')
    expect(await listing()).toEqual(['03 Grateful Dead Loser.mp3', 'a.flac', 'b.flac'])
  })

  it('counts a file that keeps its name as done', async () => {
    const session = await open('a.flac')
    expect(
      await session.rename({ folder: dir.path, files: [{ from: 'a.flac', to: 'a.flac' }] })
    ).toEqual([{ from: 'a.flac', to: 'a.flac', ok: true }])
  })

  it('never replaces a file that isn’t being renamed', async () => {
    const session = await open('a.flac', 'taken.flac', 'notes.txt')
    await dir.put('notes.flac.txt', 'x')
    const [result] = await session.rename({
      folder: dir.path,
      files: [{ from: 'a.flac', to: 'taken.flac' }]
    })
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining('already in the folder')
    })
    expect(await contentOf('a.flac')).toBe('a.flac')
    expect(await contentOf('taken.flac')).toBe('taken.flac')
    // No temporary files are left behind.
    expect((await listing()).filter((n) => n.startsWith('.'))).toEqual([])
  })

  it('reports a file that couldn’t be moved, and carries on', async () => {
    const session = await open('a.flac', 'b.flac')
    fsRename.fn.mockRejectedValueOnce(new Error('EBUSY: resource busy'))
    const results = await session.rename({
      folder: dir.path,
      files: [
        { from: 'a.flac', to: 'x.flac' },
        { from: 'b.flac', to: 'y.flac' }
      ]
    })
    expect(results).toEqual([
      { from: 'a.flac', to: 'x.flac', ok: false, error: 'EBUSY: resource busy' },
      { from: 'b.flac', to: 'y.flac', ok: true }
    ])
    expect(await listing()).toEqual(['a.flac', 'y.flac'])
  })

  it('says where a file was left if it can’t be put back', async () => {
    const session = await open('a.flac', 'taken.flac')
    const real = fsRename.fn.getMockImplementation()!
    fsRename.fn.mockImplementationOnce(real).mockRejectedValueOnce(new Error('EPERM'))
    const [result] = await session.rename({
      folder: dir.path,
      files: [{ from: 'a.flac', to: 'taken.flac' }]
    })
    expect(result.error).toMatch(
      /already in the folder\. It was left as "\.setscribe-rename-.*\.flac"\./
    )
  })

  it.each([
    [
      'another folder',
      { folder: '/elsewhere', files: [{ from: 'a.flac', to: 'b.flac' }] },
      'Choose the folder again'
    ],
    ['a file not in it', { files: [{ from: 'x.flac', to: 'b.flac' }] }, 'isn’t an audio file'],
    [
      'an unsafe name',
      { files: [{ from: 'a.flac', to: '../b.flac' }] },
      'can’t be used as a file name'
    ],
    ['a new extension', { files: [{ from: 'a.flac', to: 'a.mp3' }] }, 'must keep the extension'],
    [
      'a file twice',
      {
        files: [
          { from: 'a.flac', to: 'b.flac' },
          { from: 'a.flac', to: 'c.flac' }
        ]
      },
      'listed twice'
    ],
    [
      'the same new name twice',
      {
        files: [
          { from: 'a.flac', to: 'X.flac' },
          { from: 'b.flac', to: 'x.flac' }
        ]
      },
      'same name'
    ]
  ])('refuses %s, renaming nothing', async (_label, request, message) => {
    const session = await open('a.flac', 'b.flac')
    await expect(
      session.rename({ folder: dir.path, ...request } as Parameters<typeof session.rename>[0])
    ).rejects.toThrow(message)
    expect(await listing()).toEqual(['a.flac', 'b.flac'])
  })

  it('refuses before a folder is picked', async () => {
    await expect(
      new AudioFolderSession().rename({ folder: dir.path, files: [{ from: 'a', to: 'b' }] })
    ).rejects.toThrow('Choose the folder again')
  })
})

describe('AudioFolderSession.convert', () => {
  it('says while it’s converting, and waits for a cancelled conversion to stop', async () => {
    await dir.put('a.shn', makeShn())
    await dir.put('b.shn', makeShn())
    const session = new AudioFolderSession()
    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir.path] })
    await session.pick(null)
    expect(session.isConverting()).toBe(false)
    await session.stopConverting()
    const running = session.convert(
      {
        folder: dir.path,
        files: ['a.shn', 'b.shn'],
        output: { format: 'flac', level: 0 },
        originals: { mode: 'keep' }
      },
      () => {}
    )
    expect(session.isConverting()).toBe(true)
    await session.stopConverting()
    expect(session.isConverting()).toBe(false)
    const { results, savedIn } = await running
    expect(results.every((r) => !r.ok)).toBe(true)
    expect(savedIn).toBeUndefined()
  })

  it('leaves an original in place if it can’t be moved into the subfolder', async () => {
    await dir.put('a.shn', makeShn())
    const session = new AudioFolderSession()
    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir.path] })
    await session.pick(null)
    // The first rename gives the new file its name; the second moves the original.
    const real = fsRename.fn.getMockImplementation()!
    fsRename.fn.mockImplementationOnce(real).mockRejectedValueOnce(new Error('EBUSY'))
    const {
      results: [result]
    } = await session.convert(
      {
        folder: dir.path,
        files: ['a.shn'],
        output: { format: 'flac', level: 0 },
        originals: { mode: 'subfolder', name: 'shn' }
      },
      () => {}
    )
    expect(result).toEqual({ file: 'a.shn', ok: true, output: 'a.flac', checksum: 'none' })
    expect((await readdir(dir.path)).sort()).toEqual(['a.flac', 'a.shn', 'shn'])
  })
})
