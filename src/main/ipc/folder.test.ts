// IPC: Choosing, reading, rescanning and renaming in the audio folder.
// Shared setup (Electron and the services mocked) is in test-utils/ipc-harness.ts.
import { dir, invoke, m, pickFolder } from '../test-utils/ipc-harness'
import { readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeAdts } from '../test-utils/aac-fixture'
import { makeMp3 } from '../test-utils/mp3-fixture'
import { makeMp4 } from '../test-utils/mp4-fixture'
import { makeFlac } from '../test-utils/flac-fixture'

describe('audio:pick-folder', () => {
  it('returns null when the dialog is cancelled', async () => {
    m.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    expect(await invoke('audio:pick-folder')).toBeNull()
  })

  it('opens a folder picker, parented to the window when there is one', async () => {
    await pickFolder()
    const [win, options] = m.showOpenDialog.mock.calls[0]
    expect(win).toBe(m.window)
    expect(options.properties).toEqual(['openDirectory'])

    m.window = null
    await pickFolder()
    expect(m.showOpenDialog.mock.calls[1]).toHaveLength(1)
  })

  it('reads every existing tag, and numbers from tags first, then file names', async () => {
    await writeFile(
      join(dir, '01 x.flac'),
      makeFlac({ comments: ['TITLE=Wrong title', 'tracknumber=3/12', 'DISCNUMBER=2'] }).file
    )
    await writeFile(join(dir, 'gd77d1t02.flac'), makeFlac({ comments: ['TITLE=Loser'] }).file)
    await writeFile(join(dir, 'untitled.flac'), makeFlac().file)
    await writeFile(join(dir, '10 broken.flac'), 'not flac')
    await writeFile(join(dir, 'cover.jpg'), 'jpg')

    expect(await pickFolder()).toEqual({
      folder: dir,
      // No text file lists a setlist.
      setlists: [],
      files: [
        {
          name: '01 x.flac',
          title: 'Wrong title',
          trackNumber: 3,
          discNumber: 2,
          numberSource: 'tag',
          format: 'flac',
          codec: 'FLAC',
          tags: { TITLE: ['Wrong title'], TRACKNUMBER: ['3/12'], DISCNUMBER: ['2'] }
        },
        {
          name: '10 broken.flac',
          trackNumber: 10,
          discNumber: undefined,
          numberSource: 'filename',
          error: 'Not a FLAC file (no "fLaC" marker).'
        },
        {
          name: 'gd77d1t02.flac',
          title: 'Loser',
          trackNumber: 2,
          discNumber: 1,
          numberSource: 'filename',
          format: 'flac',
          codec: 'FLAC',
          tags: { TITLE: ['Loser'] }
        },
        { name: 'untitled.flac', format: 'flac', codec: 'FLAC', title: undefined, tags: {} }
      ]
    })
  })
})

describe('audio:pick-folder with mixed formats', () => {
  it('detects each file’s format and codec and reads its tags', async () => {
    await writeFile(join(dir, '01.flac'), makeFlac({ comments: ['TITLE=A'] }).file)
    await writeFile(join(dir, '02.mp3'), makeMp3().file)
    await writeFile(join(dir, '03.aac'), makeAdts().file)
    await writeFile(join(dir, '04.m4a'), makeMp4({ codec: 'alac', withUserData: true }).file)
    await writeFile(join(dir, '05.mp3'), makeFlac().file)
    const { files } = (await pickFolder()) as { files: Record<string, unknown>[] }
    expect(files.map((f) => [f.name, f.format, f.codec, f.note])).toEqual([
      ['01.flac', 'flac', 'FLAC', undefined],
      ['02.mp3', 'mp3', 'MP3', undefined],
      ['03.aac', 'aac', 'AAC', undefined],
      ['04.m4a', 'mp4', 'ALAC (M4A)', undefined],
      ['05.mp3', 'flac', 'FLAC', 'Named .mp3 but contains FLAC audio.']
    ])
    expect(files[3]).toMatchObject({
      title: 'Existing title',
      trackNumber: 4,
      numberSource: 'filename'
    })
  })
})

describe('audio:pick-folder with combined disc/track numbers', () => {
  it('decodes TRACKNUMBER=101 as disc 1, track 1 when there is no DISCNUMBER', async () => {
    await writeFile(join(dir, 'gd73d1t01.flac'), makeFlac({ comments: ['TRACKNUMBER=101'] }).file)
    await writeFile(join(dir, 'gd73d3t02.flac'), makeFlac({ comments: ['TRACKNUMBER=302'] }).file)
    const { files } = (await pickFolder()) as { files: Record<string, unknown>[] }
    expect(files.map((f) => [f.name, f.discNumber, f.trackNumber, f.numberSource])).toEqual([
      ['gd73d1t01.flac', 1, 1, 'tag'],
      ['gd73d3t02.flac', 3, 2, 'tag']
    ])
  })
})

describe('audio:pick-setlist', () => {
  it('asks for a folder first, and accepts only a file name or nothing to select', async () => {
    await expect(invoke('audio:pick-setlist', null)).rejects.toThrow('Choose the folder first.')
    await expect(invoke('audio:pick-setlist', '')).rejects.toThrow()
    await expect(invoke('audio:pick-setlist', 'x'.repeat(256))).rejects.toThrow()
    expect(m.showOpenDialog).not.toHaveBeenCalled()
  })

  it('reads the text file chosen in the picked folder', async () => {
    await pickFolder()
    const list = join(dir, 'gd77.txt')
    await writeFile(list, '1. Bertha\n2. Loser')
    m.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [list] })
    expect(await invoke('audio:pick-setlist', 'gd77.txt')).toEqual({
      name: 'gd77.txt',
      setlist: { tracks: [{ title: 'Bertha' }, { title: 'Loser' }] }
    })
    const [win, options] = m.showOpenDialog.mock.calls.at(-1)!
    expect(win).toBe(m.window)
    expect(options.defaultPath).toBe(list)
  })
})

describe('audio:rescan', () => {
  it('returns null before a folder has been chosen', async () => {
    expect(await invoke('audio:rescan')).toBeNull()
  })

  it('re-reads the chosen folder', async () => {
    await pickFolder()
    await writeFile(join(dir, '01.flac'), makeFlac({ comments: ['TITLE=New'] }).file)
    expect(await invoke('audio:rescan')).toMatchObject({
      folder: dir,
      files: [{ name: '01.flac', title: 'New' }]
    })
  })
})

describe('audio:rename', () => {
  it('renames files in the chosen folder', async () => {
    await writeFile(join(dir, '01.flac'), makeFlac().file)
    await pickFolder()
    expect(
      await invoke('audio:rename', {
        folder: dir,
        files: [{ from: '01.flac', to: '01 Loser.flac' }]
      })
    ).toEqual([{ from: '01.flac', to: '01 Loser.flac', ok: true }])
    expect(await readdir(dir)).toEqual(['01 Loser.flac'])
  })

  it('refuses a request with no files, or before a folder is chosen', async () => {
    await expect(invoke('audio:rename', { folder: dir, files: [] })).rejects.toThrow(
      'There are no files to rename.'
    )
    await expect(
      invoke('audio:rename', { folder: dir, files: [{ from: 'a.flac', to: 'b.flac' }] })
    ).rejects.toThrow('Choose the folder again before renaming files.')
  })
})
