import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeAdts } from '../test-utils/aac-fixture'
import { makeFlac } from '../test-utils/flac-fixture'
import { id3 } from '../test-utils/id3-fixture'
import { makeMp3 } from '../test-utils/mp3-fixture'
import { makeMp4 } from '../test-utils/mp4-fixture'
import { useTempDir } from '../test-utils/temp-dir'
import {
  AUDIO_EXTENSIONS,
  FORMAT_LABELS,
  detectFormat,
  listAudioFiles,
  sniffFormat
} from './detect'

const dir = useTempDir()

describe('listAudioFiles', () => {
  it('lists supported audio files in natural order, skipping others, hidden files and folders', async () => {
    for (const name of [
      '10 x.flac',
      '2 x.MP3',
      '1 x.m4a',
      '3 x.aac',
      '4 x.mp4',
      '5 x.alac',
      'cover.jpg',
      '.hidden.mp3',
      'notes.txt',
      'x.wav'
    ]) {
      await dir.put(name, '')
    }
    await mkdir(join(dir.path, 'sub.flac'))
    expect(await listAudioFiles(dir.path)).toEqual([
      '1 x.m4a',
      '2 x.MP3',
      '3 x.aac',
      '4 x.mp4',
      '5 x.alac',
      '10 x.flac'
    ])
  })

  it('returns an empty list for a folder with no audio files', async () => {
    expect(await listAudioFiles(dir.path)).toEqual([])
  })

  it('rejects a folder that does not exist', async () => {
    await expect(listAudioFiles(join(dir.path, 'missing'))).rejects.toThrow()
  })
})

describe('AUDIO_EXTENSIONS and FORMAT_LABELS', () => {
  it('maps each extension to a format', () => {
    expect(AUDIO_EXTENSIONS).toEqual({
      '.flac': 'flac',
      '.mp3': 'mp3',
      '.aac': 'aac',
      '.m4a': 'mp4',
      '.mp4': 'mp4',
      '.alac': 'mp4'
    })
  })

  it('labels every format', () => {
    expect(FORMAT_LABELS).toEqual({ flac: 'FLAC', mp3: 'MP3', aac: 'AAC', mp4: 'M4A' })
  })
})

describe('sniffFormat', () => {
  const tag = id3(3, [['TIT2', 'x']])
  it.each([
    ['FLAC', makeFlac().file, 'flac'],
    ['FLAC behind an ID3 tag', makeFlac({ id3: true }).file, 'flac'],
    ['MP3', makeMp3().file, 'mp3'],
    ['MP3 behind an ID3 tag', Buffer.concat([tag, makeMp3().file]), 'mp3'],
    ['ADTS AAC', makeAdts().file, 'aac'],
    ['ADTS AAC behind an ID3 tag', Buffer.concat([tag, makeAdts().file]), 'aac'],
    ['M4A', makeMp4().file, 'mp4'],
    ['ALAC M4A', makeMp4({ codec: 'alac' }).file, 'mp4']
  ])('recognises %s', async (_label, data, format) => {
    expect(await sniffFormat(await dir.put('x.bin', data))).toBe(format)
  })

  it.each([
    ['text', Buffer.from('hello, this is not audio')],
    ['an empty file', Buffer.alloc(0)],
    ['an ID3 tag with nothing after it', tag],
    ['a sync word with a reserved layer', Buffer.from([0xff, 0xe0, 0, 0, 0, 0])]
  ])('returns null for %s', async (_label, data) => {
    expect(await sniffFormat(await dir.put('x.bin', data))).toBeNull()
  })
})

describe('detectFormat', () => {
  it('uses the content', async () => {
    expect(await detectFormat(await dir.put('a.mp3', makeMp3().file))).toEqual({ format: 'mp3' })
  })

  it('falls back to the extension when the content is not recognised', async () => {
    const junkThenMp3 = Buffer.concat([Buffer.alloc(32), makeMp3().file])
    expect(await detectFormat(await dir.put('a.mp3', junkThenMp3))).toEqual({ format: 'mp3' })
  })

  it('trusts the content over a wrong extension, and says so', async () => {
    expect(await detectFormat(await dir.put('a.mp3', makeFlac().file))).toEqual({
      format: 'flac',
      note: 'Named .mp3 but contains FLAC audio.'
    })
    expect(await detectFormat(await dir.put('b.aac', makeMp4().file))).toEqual({
      format: 'mp4',
      note: 'Named .aac but contains M4A audio.'
    })
  })

  it('recognises content even with an unknown extension', async () => {
    expect(await detectFormat(await dir.put('a.bin', makeFlac().file))).toEqual({
      format: 'flac'
    })
  })

  it('rejects a file it can’t identify either way', async () => {
    await expect(detectFormat(await dir.put('a.txt', 'text'))).rejects.toThrow(
      /Not a recognised audio file/
    )
  })
})
