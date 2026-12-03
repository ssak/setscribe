import { describe, expect, it } from 'vitest'
import type { ConvertibleFile } from '../../../shared/types'
import {
  defaultSaveAs,
  defaultSubfolder,
  describeFiles,
  describeProbe,
  parseLevel,
  parseMp3,
  pendingConversions,
  toRequest
} from './convert-options'

const shn = (name: string): ConvertibleFile => ({ name, format: 'shn' })

describe('parseLevel and parseMp3', () => {
  it('read remembered values, falling back to the defaults', () => {
    expect(parseLevel('8')).toBe(8)
    expect(parseLevel('9')).toBe(5)
    expect(parseLevel('x')).toBe(5)
    expect(parseMp3('320')).toBe('320')
    expect(parseMp3('128')).toBe('v0')
  })
})

describe('pendingConversions', () => {
  it('leaves out files already converted, ignoring case', () => {
    expect(
      pendingConversions({
        folder: '/f',
        files: [{ name: 'D1T01.flac' }],
        convertible: { files: [shn('d1t01.shn'), shn('d1t02.shn')] }
      })
    ).toEqual([shn('d1t02.shn')])
    expect(pendingConversions({ folder: '/f', files: [] })).toEqual([])
  })
})

describe('defaultSubfolder', () => {
  it('names it after the format, or "originals" for a mix', () => {
    expect(defaultSubfolder([shn('a.shn'), shn('b.shn')])).toBe('shn')
    expect(defaultSubfolder([{ name: 'a.wv', format: 'wavpack' }])).toBe('wv')
    expect(defaultSubfolder([shn('a.shn'), { name: 'b.ape', format: 'ape' }])).toBe('originals')
  })
})

describe('describeFiles', () => {
  it('counts an audio CD’s tracks', () => {
    const track = (name: string): ConvertibleFile => ({ name, format: 'cda' })
    expect(describeFiles([track('Track01.cda')])).toBe('1 CD track')
    expect(describeFiles([track('Track01.cda'), shn('a.shn')])).toBe('1 CD and 1 SHN files')
  })

  it('counts the files by format', () => {
    expect(describeFiles([shn('a.shn')])).toBe('1 SHN file')
    expect(describeFiles([shn('a.shn'), shn('b.shn')])).toBe('2 SHN files')
    expect(
      describeFiles([
        shn('a.shn'),
        { name: 'b.wav', format: 'wav' },
        { name: 'c.aiff', format: 'aiff' }
      ])
    ).toBe('1 SHN, 1 WAV and 1 AIFF files')
  })
})

describe('describeProbe', () => {
  it('gives the bit depth, rate and channels', () => {
    expect(describeProbe({ sampleRate: 44100, channels: 2, bits: 16 })).toBe(
      '16-bit 44.1 kHz stereo'
    )
    expect(describeProbe({ sampleRate: 48000, channels: 1 })).toBe('48 kHz mono')
    expect(describeProbe({ sampleRate: 96000, channels: 6, bits: 24 })).toBe(
      '24-bit 96 kHz 6 channels'
    )
  })
})

describe('toRequest', () => {
  const choices = {
    format: 'flac',
    level: 8,
    mp3: 'v2',
    originals: 'subfolder',
    subfolder: ' shn ',
    saveAs: ' gd77-05-08 '
  } as const

  it('asks for FLAC or MP3, moving the originals or keeping them', () => {
    expect(toRequest('/f', [shn('a.shn')], choices)).toEqual({
      folder: '/f',
      files: ['a.shn'],
      output: { format: 'flac', level: 8 },
      originals: { mode: 'subfolder', name: 'shn' }
    })
    expect(
      toRequest('/f', [shn('a.shn')], { ...choices, format: 'mp3', originals: 'keep' })
    ).toMatchObject({ output: { format: 'mp3', quality: 'v2' }, originals: { mode: 'keep' } })
    expect(toRequest('/f', [shn('a.shn')], { ...choices, originals: 'trash' }).originals).toEqual({
      mode: 'trash'
    })
  })

  it('asks to save the new files in a named folder (from a CD)', () => {
    expect(toRequest('/f', [shn('a.shn')], { ...choices, originals: 'copy' }).originals).toEqual({
      mode: 'copy',
      name: 'gd77-05-08'
    })
  })

  it('asks for WAV when ripping a CD to it', () => {
    expect(
      toRequest('/f', [shn('a.shn')], { ...choices, format: 'wav', originals: 'copy' }).output
    ).toEqual({ format: 'wav' })
  })
})

describe('defaultSaveAs', () => {
  it('uses the CD folder’s name', () => {
    expect(defaultSaveAs('/media/me/gd77-05-08', [])).toBe('gd77-05-08')
    expect(defaultSaveAs('E:\\gd77-05-08\\', [])).toBe('gd77-05-08')
  })

  it('uses the first text file’s name for a drive, else “CD”', () => {
    for (const drive of ['D:\\', '/mnt/d', '/run/user/1000/gvfs/cdda:host=sr0']) {
      expect(defaultSaveAs(drive, ['gd77-05-08.txt', 'info.txt'])).toBe('gd77-05-08')
      expect(defaultSaveAs(drive, [])).toBe('CD')
    }
    expect(defaultSaveAs('/mnt/d', ['.txt'])).toBe('CD')
  })
})
