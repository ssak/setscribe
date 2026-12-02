// IPC: Converting SHN and other formats to FLAC or MP3.
// Shared setup (Electron and the services mocked) is in test-utils/ipc-harness.ts.
import { dir, event, invoke, m, pickFolder } from '../test-utils/ipc-harness'
import { createHash } from 'node:crypto'
import { chmod, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeFlac } from '../test-utils/flac-fixture'
import { makeShn, makeWav, pcmBytes, tone } from '../test-utils/shn-fixture'
import { AudioFolderSession } from '../audio-folder'
import { CdReader, SECTOR_BYTES, type ReadSectors } from '../audio/cd-reader'
import { pcmMd5 } from '../audio/convert'
import type { ApiKeyStore } from '../api-key'
import type { EtreeService } from '../etree'
import type { SetlistService } from '../setlistfm'
import { registerIpcHandlers } from '.'

/**
 * Converts files through the IPC channel.
 *
 * @param request - The request.
 * @returns Each file's result.
 */
async function convertFiles(request: Record<string, unknown>): Promise<unknown> {
  return ((await invoke('audio:convert', request)) as { results: unknown }).results
}

describe('audio:convert', () => {
  const samples = tone(600)
  const pcm = createHash('md5').update(pcmBytes(samples)).digest('hex')
  const flac = { format: 'flac', level: 5 }
  const listing = async (path = dir): Promise<string[]> => (await readdir(path)).sort()

  /**
   * Puts SHN files in the folder and opens it.
   *
   * @param names - The SHN files.
   * @returns The folder as scanned.
   */
  async function openShn(...names: string[]): Promise<Record<string, unknown>> {
    for (const name of names) await writeFile(join(dir, name), makeShn(samples))
    return (await pickFolder()) as Record<string, unknown>
  }

  it('lists convertible files when the folder is read, with what the first one holds', async () => {
    const folder = await openShn('d1t02.shn', 'd1t01.shn')
    expect(folder.files).toEqual([])
    expect(folder.convertible).toEqual({
      files: [
        { name: 'd1t01.shn', format: 'shn' },
        { name: 'd1t02.shn', format: 'shn' }
      ],
      about: { sampleRate: 44100, channels: 2, bits: 16 }
    })
  })

  it('lists convertible files even when ffmpeg can’t read the first one', async () => {
    await writeFile(join(dir, 'a.shn'), 'not audio')
    expect(((await pickFolder()) as Record<string, unknown>).convertible).toEqual({
      files: [{ name: 'a.shn', format: 'shn' }]
    })
  })

  it('converts, reports progress, moves the originals into a subfolder with copies of the text and checksum files', async () => {
    await writeFile(join(dir, 'gd.txt'), 'setlist')
    await writeFile(join(dir, 'gd.st5'), `${pcm}  [shntool]  d1t01.shn\n`)
    await writeFile(join(dir, 'gd.ffp'), 'ffp')
    await openShn('d1t01.shn', 'd1t02.shn')
    const results = await convertFiles({
      folder: dir,
      files: ['d1t01.shn', 'd1t02.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'shn' }
    })
    expect(results).toEqual([
      { file: 'd1t01.shn', ok: true, output: 'd1t01.flac', checksum: 'ok', moved: true },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.flac', checksum: 'none', moved: true }
    ])
    expect(await listing()).toEqual([
      'd1t01.flac',
      'd1t02.flac',
      'gd.ffp',
      'gd.st5',
      'gd.txt',
      'shn'
    ])
    expect(await listing(join(dir, 'shn'))).toEqual([
      'd1t01.shn',
      'd1t02.shn',
      'gd.ffp',
      'gd.st5',
      'gd.txt'
    ])
    expect(event.sender.send.mock.calls).toEqual([
      ['audio:convert-progress', { done: 0, total: 2, file: 'd1t01.shn' }],
      ['audio:convert-progress', { done: 1, total: 2, file: 'd1t02.shn' }],
      ['audio:convert-progress', { done: 2, total: 2 }]
    ])
    // The new files are what the folder now holds.
    const rescanned = (await invoke('audio:rescan')) as Record<string, unknown>
    expect((rescanned.files as { name: string }[]).map((f) => f.name)).toEqual([
      'd1t01.flac',
      'd1t02.flac'
    ])
    expect(rescanned).not.toHaveProperty('convertible')
  })

  it('skips a file whose checksum doesn’t match, and leaves it in place', async () => {
    await writeFile(join(dir, 'gd.md5'), `${'0'.repeat(32)} *d1t01.shn\n`)
    await openShn('d1t01.shn', 'd1t02.shn')
    const results = await convertFiles({
      folder: dir,
      files: ['d1t01.shn', 'd1t02.shn'],
      output: { format: 'mp3', quality: 'v2' },
      originals: { mode: 'subfolder', name: 'shn' }
    })
    expect(results).toEqual([
      {
        file: 'd1t01.shn',
        ok: false,
        error: 'It doesn’t match its checksum in “gd.md5”, so the copy may be damaged.'
      },
      { file: 'd1t02.shn', ok: true, output: 'd1t02.mp3', checksum: 'none', moved: true }
    ])
    expect(await listing()).toEqual(['d1t01.shn', 'd1t02.mp3', 'gd.md5', 'shn'])
  })

  it('checks whole-file MD5s and audio MD5s, and reports an audio mismatch', async () => {
    const file = makeWav(samples)
    await writeFile(join(dir, 'a.wav'), file)
    await writeFile(join(dir, 'b.wav'), file)
    await writeFile(
      join(dir, 'x.md5'),
      `${createHash('md5').update(file).digest('hex')} *a.wav\n${'1'.repeat(32)}  [shntool]  b.wav\n`
    )
    await pickFolder()
    const results = (await convertFiles({
      folder: dir,
      files: ['a.wav', 'b.wav'],
      output: flac,
      originals: { mode: 'keep' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.ok, r.checksum, r.error])).toEqual([
      ['a.wav', true, 'ok', undefined],
      [
        'b.wav',
        false,
        undefined,
        'It doesn’t match its checksum in “x.md5”, so the copy may be damaged.'
      ]
    ])
    expect(await listing()).toEqual(['a.flac', 'a.wav', 'b.wav', 'x.md5'])
  })

  it('deletes an original the subfolder already holds from an earlier conversion, but only an identical one', async () => {
    await openShn('a.shn', 'b.shn', 'c.shn')
    await mkdir(join(dir, 'shn'))
    await writeFile(join(dir, 'shn', 'a.shn'), makeShn(samples))
    await writeFile(join(dir, 'shn', 'b.shn'), 'a different file')
    await mkdir(join(dir, 'shn', 'c.shn'))
    const results = (await convertFiles({
      folder: dir,
      files: ['a.shn', 'b.shn', 'c.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'shn' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.moved])).toEqual([
      ['a.shn', true],
      ['b.shn', undefined],
      ['c.shn', undefined]
    ])
    expect(await listing()).toEqual(['a.flac', 'b.flac', 'b.shn', 'c.flac', 'c.shn', 'shn'])
    expect(await readFile(join(dir, 'shn', 'b.shn'), 'utf8')).toBe('a different file')
  })

  it('leaves originals in place when asked, and when the subfolder already has them', async () => {
    await openShn('a.shn', 'b.shn')
    await mkdir(join(dir, 'old'))
    await writeFile(join(dir, 'old', 'a.shn'), 'older copy')
    await writeFile(join(dir, 'notes.txt'), 'new notes')
    await writeFile(join(dir, 'old', 'notes.txt'), 'old notes')
    const results = (await convertFiles({
      folder: dir,
      files: ['a.shn', 'b.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'old' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.moved])).toEqual([
      ['a.shn', undefined],
      ['b.shn', true]
    ])
    expect(await readFile(join(dir, 'old', 'notes.txt'), 'utf8')).toBe('old notes')
    expect(await listing()).toEqual(['a.flac', 'a.shn', 'b.flac', 'notes.txt', 'old'])
  })

  it('moves the converted originals to the trash, leaving any it can’t in place', async () => {
    await writeFile(join(dir, 'c.shn'), 'not audio')
    await openShn('a.shn', 'b.shn')
    m.trashItem.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('No trash here'))
    const results = await convertFiles({
      folder: dir,
      files: ['a.shn', 'b.shn', 'c.shn'],
      output: flac,
      originals: { mode: 'trash' }
    })
    expect(results).toEqual([
      { file: 'a.shn', ok: true, output: 'a.flac', checksum: 'none', trashed: true },
      { file: 'b.shn', ok: true, output: 'b.flac', checksum: 'none', notTrashed: 'No trash here' },
      { file: 'c.shn', ok: false, error: expect.any(String) }
    ])
    // Only the originals that converted go to the trash.
    expect(m.trashItem.mock.calls).toEqual([[join(dir, 'a.shn')], [join(dir, 'b.shn')]])
  })

  it('deletes the converted originals for good where there’s no real trash (WSL), and says so', async () => {
    registerIpcHandlers({
      setlist: m.setlist as unknown as SetlistService,
      etree: m.etree as unknown as EtreeService,
      folders: new AudioFolderSession(undefined, true),
      keys: m.keys as unknown as ApiKeyStore,
      verifyKey: m.verifyKey
    })
    const folder = await openShn('a.shn')
    expect(folder.convertible).toMatchObject({ deletePermanently: true })
    const results = await convertFiles({
      folder: dir,
      files: ['a.shn'],
      output: flac,
      originals: { mode: 'trash' }
    })
    expect(results).toEqual([
      { file: 'a.shn', ok: true, output: 'a.flac', checksum: 'none', trashed: true }
    ])
    expect(m.trashItem).not.toHaveBeenCalled()
    expect(await listing()).toEqual(['a.flac'])
  })

  it('moves nothing when nothing converted', async () => {
    await writeFile(join(dir, 'a.shn'), 'not audio')
    await pickFolder()
    const [result] = (await convertFiles({
      folder: dir,
      files: ['a.shn'],
      output: flac,
      originals: { mode: 'subfolder', name: 'shn' }
    })) as Record<string, unknown>[]
    expect(result.ok).toBe(false)
    expect(await listing()).toEqual(['a.shn'])
  })

  it('stops at the file being converted when cancelled, marking the rest cancelled', async () => {
    await openShn('a.shn', 'b.shn', 'c.shn')
    event.sender.send.mockImplementation((_channel: string, p: { done: number }) => {
      if (p.done === 1) void invoke('audio:cancel-convert')
    })
    const results = (await convertFiles({
      folder: dir,
      files: ['a.shn', 'b.shn', 'c.shn'],
      output: flac,
      originals: { mode: 'keep' }
    })) as Record<string, unknown>[]
    expect(results.map((r) => [r.file, r.ok, r.error])).toEqual([
      ['a.shn', true, undefined],
      ['b.shn', false, 'Cancelled.'],
      ['c.shn', false, 'Cancelled.']
    ])
    expect(await listing()).toEqual(['a.flac', 'a.shn', 'b.shn', 'c.shn'])
    // Cancelling with nothing running does nothing.
    await expect(invoke('audio:cancel-convert')).resolves.toBeUndefined()
  })

  it('checks the request', async () => {
    await openShn('a.shn')
    await writeFile(join(dir, 'b.flac'), makeFlac().file)
    const ask = (patch: Record<string, unknown>): Promise<unknown> =>
      invoke('audio:convert', {
        folder: dir,
        files: ['a.shn'],
        output: flac,
        originals: { mode: 'keep' },
        ...patch
      })
    await expect(ask({ folder: tmpdir() })).rejects.toThrow('Choose the folder again')
    await expect(ask({ files: ['b.flac'] })).rejects.toThrow('isn’t a file that can be converted')
    await expect(ask({ files: ['a.shn', 'a.shn'] })).rejects.toThrow('A file is listed twice.')
    await expect(ask({ originals: { mode: 'subfolder', name: '../up' } })).rejects.toThrow(
      'can’t be used as a folder name'
    )
    await expect(ask({ files: [] })).rejects.toThrow('There are no files to convert.')
    await expect(ask({ output: { format: 'flac', level: 9 } })).rejects.toThrow()
    await expect(ask({ output: { format: 'ogg' } })).rejects.toThrow()
    await expect(ask({ output: { format: 'wav' } })).rejects.toThrow(
      'WAV is only for ripping a CD into another folder.'
    )
  })

  it('refuses a second conversion while one is running', async () => {
    await openShn('a.shn')
    const request = { folder: dir, files: ['a.shn'], output: flac, originals: { mode: 'keep' } }
    const first = invoke('audio:convert', request)
    await expect(invoke('audio:convert', request)).rejects.toThrow('already being converted')
    await first
  })

  it('needs a folder', async () => {
    await expect(
      invoke('audio:convert', {
        folder: dir,
        files: ['a.shn'],
        output: flac,
        originals: { mode: 'keep' }
      })
    ).rejects.toThrow('Choose the folder again')
  })
})

describe('converting from a CD (a folder that can’t be written to)', () => {
  const samples = tone(600)
  const flac = { format: 'flac', level: 5 }
  // Root can write anywhere, so a read-only folder can't be made for it.
  const asRoot = process.getuid?.() === 0

  /**
   * Makes a read-only "CD" folder with WAV files and a text file, runs the
   * test, and makes it writable again so it can be removed.
   *
   * @param test - The test, given the CD folder.
   */
  async function withCd(test: (cd: string) => Promise<void>): Promise<void> {
    const cd = join(dir, 'gd77-05-08')
    await mkdir(cd)
    await writeFile(join(cd, 'd1t01.wav'), makeWav(samples))
    await writeFile(join(cd, 'd1t02.wav'), makeWav(samples))
    await writeFile(join(cd, 'gd77-05-08.txt'), 'setlist')
    await writeFile(join(cd, 'gd77-05-08.12345.nfo'), 'info')
    await writeFile(join(cd, 'gd77-05-08.cue'), 'cue')
    await writeFile(join(cd, 'cover.jpg'), 'jpg')
    await chmod(cd, 0o555)
    try {
      await test(cd)
    } finally {
      await chmod(cd, 0o755)
    }
  }

  /**
   * Opens a folder in the (mocked) folder picker.
   *
   * @param folder - The folder.
   * @returns The folder as scanned.
   */
  async function open(folder: string): Promise<Record<string, unknown>> {
    m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [folder] })
    return (await invoke('audio:pick-folder')) as Record<string, unknown>
  }

  /**
   * Chooses the output folder in the (mocked) folder picker.
   *
   * @returns The output folder.
   */
  async function chooseOutput(): Promise<string> {
    const out = join(dir, 'music')
    await mkdir(out, { recursive: true })
    m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [out] })
    expect(await invoke('audio:pick-output-folder')).toBe(out)
    return out
  }

  it.skipIf(asRoot)('says the folder can’t be written to', async () => {
    await withCd(async (cd) => {
      const folder = await open(cd)
      expect(folder.convertible).toMatchObject({ readOnly: true })
      expect(folder).toMatchObject({ audioCd: true })
      expect(await readdir(cd)).not.toContain(expect.stringMatching(/^\.setscribe/))
    })
  })

  it('doesn’t mark a folder that can be written to, and leaves no test file behind', async () => {
    await writeFile(join(dir, 'a.wav'), makeWav(samples))
    const folder = await pickFolder()
    expect((folder as Record<string, unknown>).convertible).not.toHaveProperty('readOnly')
    expect(await readdir(dir)).toEqual(['a.wav'])
  })

  it('remembers the output folder, and starts the picker there', async () => {
    expect(await invoke('audio:output-folder')).toBeNull()
    const out = await chooseOutput()
    expect(await invoke('audio:output-folder')).toBe(out)
    m.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    expect(await invoke('audio:pick-output-folder')).toBeNull()
    expect(m.showOpenDialog.mock.lastCall?.[1]).toMatchObject({
      defaultPath: out,
      properties: ['openDirectory', 'createDirectory']
    })
    expect(await invoke('audio:output-folder')).toBe(out)
  })

  it('opens the picker without a window too', async () => {
    m.window = null
    m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [dir] })
    expect(await invoke('audio:pick-output-folder')).toBe(dir)
    expect(m.showOpenDialog.mock.lastCall?.[0]).not.toHaveProperty('id')
  })

  it.skipIf(asRoot)(
    'saves the new files and the text file in a folder in the output folder, and lists it in the recent folders, staying on the CD',
    async () => {
      await withCd(async (cd) => {
        await open(cd)
        const out = await chooseOutput()
        const outcome = (await invoke('audio:convert', {
          folder: cd,
          files: ['d1t01.wav', 'd1t02.wav'],
          output: flac,
          originals: { mode: 'copy', name: 'gd77-05-08' }
        })) as { results: unknown[]; savedIn?: string }
        const saved = join(out, 'gd77-05-08')
        expect(outcome).toEqual({
          results: [
            { file: 'd1t01.wav', ok: true, output: 'd1t01.flac', checksum: 'none' },
            { file: 'd1t02.wav', ok: true, output: 'd1t02.flac', checksum: 'none' }
          ],
          savedIn: saved
        })
        // The user is told (by a system notification when SetScribe isn't in front).
        expect(m.notify).toHaveBeenCalledWith(m.window, saved)
        expect((await readdir(saved)).sort()).toEqual([
          'd1t01.flac',
          'd1t02.flac',
          'gd77-05-08.12345.nfo',
          'gd77-05-08.cue',
          'gd77-05-08.txt'
        ])
        expect((await readdir(cd)).sort()).toEqual([
          'cover.jpg',
          'd1t01.wav',
          'd1t02.wav',
          'gd77-05-08.12345.nfo',
          'gd77-05-08.cue',
          'gd77-05-08.txt'
        ])
        // Other folders may have been opened meanwhile: the chosen one doesn't change.
        expect(((await invoke('audio:rescan')) as { folder: string }).folder).toBe(cd)
        expect(await invoke('audio:recent-folders')).toContain(saved)
        const opened = (await invoke('audio:open-recent', saved)) as { files: unknown[] }
        expect(opened.files).toHaveLength(2)
      })
    }
  )

  it('rips WAV tracks to WAV in the output folder, holding exactly the same audio', async () => {
    const cd = join(dir, 'cd')
    await mkdir(cd)
    await writeFile(join(cd, 'd1t01.wav'), makeWav(samples))
    await open(cd)
    const out = await chooseOutput()
    expect(
      await convertFiles({
        folder: cd,
        files: ['d1t01.wav'],
        output: { format: 'wav' },
        originals: { mode: 'copy', name: 'gd' }
      })
    ).toEqual([{ file: 'd1t01.wav', ok: true, output: 'd1t01.wav', checksum: 'none' }])
    expect(await pcmMd5(join(out, 'gd', 'd1t01.wav'))).toBe(await pcmMd5(join(cd, 'd1t01.wav')))
  })

  it('never replaces files already in that folder, and stays on the CD when nothing converted', async () => {
    await writeFile(join(dir, 'a.wav'), makeWav(samples))
    await pickFolder()
    const out = await chooseOutput()
    await mkdir(join(out, 'show'))
    await writeFile(join(out, 'show', 'a.flac'), 'mine')
    const [result] = (await convertFiles({
      folder: dir,
      files: ['a.wav'],
      output: flac,
      originals: { mode: 'copy', name: 'show' }
    })) as Record<string, unknown>[]
    expect(result).toMatchObject({ ok: false, error: '“a.flac” is already in the folder.' })
    expect(await readFile(join(out, 'show', 'a.flac'), 'utf8')).toBe('mine')
    expect(((await invoke('audio:rescan')) as { folder: string }).folder).toBe(dir)
    expect(m.notify).not.toHaveBeenCalled()
  })

  it('needs an output folder and a name that can be a folder', async () => {
    await writeFile(join(dir, 'a.wav'), makeWav(samples))
    await pickFolder()
    const ask = (name: string): Promise<unknown> =>
      invoke('audio:convert', {
        folder: dir,
        files: ['a.wav'],
        output: flac,
        originals: { mode: 'copy', name }
      })
    await expect(ask('show')).rejects.toThrow('Choose where to save the files first.')
    await chooseOutput()
    await expect(ask('../up')).rejects.toThrow('can’t be used as a folder name')
  })
})

describe('an audio CD as Windows shows it', () => {
  // Two sectors: 588 stereo frames each.
  const samples = tone(588 * 2)
  const audio = pcmBytes(samples)

  /**
   * Builds a .cda placeholder for a track of the given sectors.
   *
   * @param track - The track number.
   * @param start - Its first sector.
   * @param length - Its length in sectors.
   * @returns The file's bytes.
   */
  function cda(track: number, start: number, length: number): Buffer {
    const b = Buffer.alloc(44)
    b.write('RIFFxxxxCDDAfmt ', 0, 'latin1')
    b.writeUInt16LE(track, 22)
    b.writeUInt32LE(start, 28)
    b.writeUInt32LE(length, 32)
    return b
  }

  /**
   * Uses a folder session whose CD reader reads a fake disc: each track's
   * sectors are the same tone, except those listed as unreadable.
   *
   * @param unreadable - Tracks (by first sector) whose reads fail.
   */
  function useFakeDisc(unreadable: number[] = []): void {
    const read: ReadSectors = async (_drive, start, count, sink) => {
      if (unreadable.includes(start)) throw new Error('The disc couldn’t be read at sector 9.')
      expect(count * SECTOR_BYTES).toBe(audio.length)
      sink(audio)
    }
    registerIpcHandlers({
      setlist: m.setlist as unknown as SetlistService,
      etree: m.etree as unknown as EtreeService,
      folders: new AudioFolderSession(
        undefined,
        false,
        undefined,
        undefined,
        new CdReader(read, () => 'F:')
      ),
      keys: m.keys as unknown as ApiKeyStore,
      verifyKey: m.verifyKey
    })
  }

  const sectors = audio.length / SECTOR_BYTES

  it('lists the tracks as CD audio where they can be read', async () => {
    useFakeDisc()
    await writeFile(join(dir, 'Track02.cda'), cda(2, sectors, sectors))
    await writeFile(join(dir, 'Track01.cda'), cda(1, 0, sectors))
    expect(await pickFolder()).toMatchObject({
      audioCd: true,
      convertible: {
        files: [
          { name: 'Track01.cda', format: 'cda' },
          { name: 'Track02.cda', format: 'cda' }
        ],
        about: { sampleRate: 44100, channels: 2, bits: 16 }
      }
    })
  })

  it('rips each track and converts it, checked against the audio read', async () => {
    useFakeDisc([sectors])
    await writeFile(join(dir, 'Track01.cda'), cda(1, 0, sectors))
    await writeFile(join(dir, 'Track02.cda'), cda(2, sectors, sectors))
    await pickFolder()
    const results = await convertFiles({
      folder: dir,
      files: ['Track01.cda', 'Track02.cda'],
      output: { format: 'flac', level: 5 },
      originals: { mode: 'keep' }
    })
    expect(results).toEqual([
      { file: 'Track01.cda', ok: true, output: 'Track01.flac', checksum: 'none' },
      { file: 'Track02.cda', ok: false, error: 'The disc couldn’t be read at sector 9.' }
    ])
    expect((await readdir(dir)).sort()).toEqual(['Track01.cda', 'Track01.flac', 'Track02.cda'])
    expect(await pcmMd5(join(dir, 'Track01.flac'))).toBe(
      createHash('md5').update(audio).digest('hex')
    )
  })

  it('rips tracks to WAV files in the output folder', async () => {
    useFakeDisc()
    await writeFile(join(dir, 'Track01.cda'), cda(1, 0, sectors))
    await pickFolder()
    const out = join(dir, 'music')
    await mkdir(out)
    m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [out] })
    await invoke('audio:pick-output-folder')
    const results = await convertFiles({
      folder: dir,
      files: ['Track01.cda'],
      output: { format: 'wav' },
      originals: { mode: 'copy', name: 'CD' }
    })
    expect(results).toEqual([
      { file: 'Track01.cda', ok: true, output: 'Track01.wav', checksum: 'none' }
    ])
    const wav = join(out, 'CD', 'Track01.wav')
    expect((await readFile(wav)).subarray(0, 4).toString()).toBe('RIFF')
    expect(await pcmMd5(wav)).toBe(createHash('md5').update(audio).digest('hex'))
  })

  it('is recognised by its .cda files where they can’t be read', async () => {
    await writeFile(join(dir, 'Track01.cda'), 'x')
    const folder = await pickFolder()
    expect(folder).toMatchObject({ audioCd: true })
    expect(folder).not.toHaveProperty('convertible')
  })

  it('isn’t flagged for an ordinary folder', async () => {
    await writeFile(join(dir, 'a.flac'), makeFlac().file)
    expect(await pickFolder()).not.toHaveProperty('audioCd')
  })
})
