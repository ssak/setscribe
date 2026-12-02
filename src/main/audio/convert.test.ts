import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeShn, makeWav, pcmBytes, tone } from '../test-utils/shn-fixture'
import { useTempDir } from '../test-utils/temp-dir'
import {
  CancelledError,
  convertedName,
  convertFile,
  encodeArgs,
  ffmpegPath,
  listConvertibleFiles,
  parseProbe,
  pcmMd5,
  probeAudio,
  runFfmpeg
} from './convert'

const dir = useTempDir()
const samples = tone(1000)
const md5 = createHash('md5').update(pcmBytes(samples)).digest('hex')

describe('listConvertibleFiles', () => {
  it('lists SHN, APE, WavPack, WAV and AIFF files in natural order, skipping others', async () => {
    for (const name of ['10.shn', '2.SHN', 'a.ape', 'b.wv', 'c.wav', 'd.aif', 'e.aiff']) {
      await dir.put(name, '')
    }
    await dir.put('f.flac', '')
    await dir.put('.hidden.shn', '')
    await mkdir(join(dir.path, 'sub.shn'))
    expect(await listConvertibleFiles(dir.path)).toEqual([
      { name: '2.SHN', format: 'shn' },
      { name: '10.shn', format: 'shn' },
      { name: 'a.ape', format: 'ape' },
      { name: 'b.wv', format: 'wavpack' },
      { name: 'c.wav', format: 'wav' },
      { name: 'd.aif', format: 'aiff' },
      { name: 'e.aiff', format: 'aiff' }
    ])
  })
})

describe('ffmpegPath', () => {
  it('runs ffmpeg from outside the asar archive in a packaged app', () => {
    expect(ffmpegPath('/opt/SetScribe/resources/app.asar/node_modules/ffmpeg-static/ffmpeg')).toBe(
      '/opt/SetScribe/resources/app.asar.unpacked/node_modules/ffmpeg-static/ffmpeg'
    )
    expect(ffmpegPath('C:\\SetScribe\\resources\\app.asar\\node_modules\\ffmpeg.exe')).toBe(
      'C:\\SetScribe\\resources\\app.asar.unpacked\\node_modules\\ffmpeg.exe'
    )
    expect(ffmpegPath('/dev/node_modules/ffmpeg-static/ffmpeg')).toBe(
      '/dev/node_modules/ffmpeg-static/ffmpeg'
    )
  })

  it('says when there’s no ffmpeg for this system', () => {
    expect(() => ffmpegPath(null)).toThrow('there’s no ffmpeg for this system')
  })

  it('finds the bundled ffmpeg by default', () => {
    expect(ffmpegPath()).toMatch(/ffmpeg(\.exe)?$/)
  })
})

describe('runFfmpeg', () => {
  it('reports ffmpeg’s last message when it fails', async () => {
    await expect(runFfmpeg(['-hide_banner', '-i', join(dir.path, 'missing.shn')])).rejects.toThrow(
      /No such file or directory/
    )
  })

  it('reports the exit code when ffmpeg says nothing', async () => {
    await expect(runFfmpeg(['-c'], undefined, 'false')).rejects.toThrow('ffmpeg stopped (code 1).')
  })

  it('fails when the program can’t be started', async () => {
    await expect(runFfmpeg([], undefined, join(dir.path, 'no-such-program'))).rejects.toThrow(
      /ENOENT/
    )
  })

  it('is cancelled before starting, or while running', async () => {
    const aborted = AbortSignal.abort()
    await expect(runFfmpeg(['-version'], aborted)).rejects.toBeInstanceOf(CancelledError)
    const controller = new AbortController()
    const running = runFfmpeg(['5'], controller.signal, 'sleep')
    controller.abort()
    await expect(running).rejects.toThrow('Cancelled.')
  })
})

describe('parseProbe', () => {
  it('reads the rate, channels and bits from ffmpeg’s description of the stream', () => {
    expect(parseProbe('Stream #0:0: Audio: shorten, 44100 Hz, stereo, s16p')).toEqual({
      sampleRate: 44100,
      channels: 2,
      bits: 16
    })
    expect(parseProbe('Audio: flac, 96000 Hz, stereo, s32 (24 bit)')).toEqual({
      sampleRate: 96000,
      channels: 2,
      bits: 24
    })
    expect(parseProbe('Audio: pcm_f32le, 48000 Hz, mono, flt, 1536 kb/s')).toEqual({
      sampleRate: 48000,
      channels: 1
    })
    expect(parseProbe('Audio: ape, 44100 Hz, 6 channels, s16p')).toMatchObject({ channels: 6 })
    expect(parseProbe('Audio: ape, 44100 Hz, 5.1(side), s16p')).toMatchObject({ channels: 5 })
    expect(parseProbe('Audio: ape, 44100 Hz, quad, s16p')).toMatchObject({ channels: 0 })
  })

  it('finds nothing without an audio stream', () => {
    expect(parseProbe('Invalid data found when processing input')).toBeNull()
  })
})

describe('probeAudio', () => {
  it('describes a Shorten file, and gives null for one ffmpeg can’t read', async () => {
    const shn = await dir.put('a.shn', makeShn(samples))
    expect(await probeAudio(shn)).toEqual({ sampleRate: 44100, channels: 2, bits: 16 })
    expect(await probeAudio(await dir.put('b.shn', 'not audio'))).toBeNull()
  })
})

describe('encodeArgs', () => {
  it('encodes FLAC at the chosen level, and MP3 as VBR or at a bitrate', () => {
    const start = ['-nostdin', '-hide_banner', '-y', '-i', 'a.shn', '-map', '0:a']
    expect(encodeArgs('a.shn', 'a.flac', { format: 'flac', level: 8 })).toEqual([
      ...start,
      '-c:a',
      'flac',
      '-compression_level',
      '8',
      'a.flac'
    ])
    expect(encodeArgs('a.shn', 'a.mp3', { format: 'mp3', quality: 'v0' })).toEqual([
      ...start,
      '-c:a',
      'libmp3lame',
      '-q:a',
      '0',
      'a.mp3'
    ])
    expect(encodeArgs('a.shn', 'a.mp3', { format: 'mp3', quality: '320' }).slice(-3)).toEqual([
      '-b:a',
      '320k',
      'a.mp3'
    ])
  })

  it('writes WAV at 16 or 24 bits, as the source is', () => {
    expect(encodeArgs('a.aiff', 'a.wav', { format: 'wav' }).slice(-3)).toEqual([
      '-c:a',
      'pcm_s16le',
      'a.wav'
    ])
    expect(encodeArgs('a.aiff', 'a.wav', { format: 'wav' }, 24).slice(-2)).toEqual([
      'pcm_s24le',
      'a.wav'
    ])
  })
})

describe('pcmMd5', () => {
  it('hashes the decoded audio as shntool does, whatever the container', async () => {
    expect(await pcmMd5(await dir.put('a.shn', makeShn(samples)))).toBe(md5)
    expect(await pcmMd5(await dir.put('a.wav', makeWav(samples)))).toBe(md5)
  })

  it('fails if ffmpeg reports no checksum', async () => {
    await expect(pcmMd5('a.shn', 16, undefined, 'echo')).rejects.toThrow(
      'ffmpeg didn’t report the audio’s checksum.'
    )
  })

  it('hashes 24-bit audio as 24-bit', async () => {
    expect(await pcmMd5(await dir.put('a.wav', makeWav(samples)), 24)).not.toBe(md5)
  })
})

describe('convertedName', () => {
  it('swaps the extension', () => {
    expect(convertedName('gd77d1t01.shn', { format: 'flac', level: 5 })).toBe('gd77d1t01.flac')
    expect(convertedName('a.b.WV', { format: 'mp3', quality: 'v2' })).toBe('a.b.mp3')
  })
})

describe('convertFile', () => {
  const flac = { format: 'flac', level: 5 } as const

  it('converts SHN to FLAC holding exactly the same audio, leaving no temporary file', async () => {
    await dir.put('d1t01.shn', makeShn(samples))
    expect(await convertFile(dir.path, 'd1t01.shn', flac)).toBe('d1t01.flac')
    expect(await pcmMd5(join(dir.path, 'd1t01.flac'))).toBe(md5)
    expect((await readFile(join(dir.path, 'd1t01.flac'))).subarray(0, 4).toString()).toBe('fLaC')
    expect((await readdir(dir.path)).sort()).toEqual(['d1t01.flac', 'd1t01.shn'])
  })

  it('uses the audio MD5 it’s given instead of decoding the original again', async () => {
    await dir.put('a.wav', makeWav(samples))
    await expect(
      convertFile(dir.path, 'a.wav', flac, { sourceMd5: '0'.repeat(32) })
    ).rejects.toThrow('doesn’t hold exactly the same audio')
    expect(await readdir(dir.path)).toEqual(['a.wav'])
  })

  it('converts to WAV holding exactly the same audio, and checks it does', async () => {
    await dir.put('cd/a.shn', makeShn(samples))
    const out = join(dir.path, 'out')
    await mkdir(out)
    const wav = { format: 'wav' } as const
    expect(await convertFile(join(dir.path, 'cd'), 'a.shn', wav, { into: out })).toBe('a.wav')
    expect(await pcmMd5(join(out, 'a.wav'))).toBe(md5)
    await dir.put('cd/b.shn', makeShn(samples))
    await expect(
      convertFile(join(dir.path, 'cd'), 'b.shn', wav, { into: out, sourceMd5: '0'.repeat(32) })
    ).rejects.toThrow('The WAV file doesn’t hold exactly the same audio')
    expect(await readdir(out)).toEqual(['a.wav'])
  })

  it('converts to MP3', async () => {
    await dir.put('a.wav', makeWav(samples))
    expect(await convertFile(dir.path, 'a.wav', { format: 'mp3', quality: '192' })).toBe('a.mp3')
    const mp3 = await readFile(join(dir.path, 'a.mp3'))
    expect(mp3.subarray(0, 3).toString()).toBe('ID3')
  })

  it('never replaces an existing file', async () => {
    await dir.put('a.shn', makeShn(samples))
    await dir.put('a.flac', 'mine')
    await expect(convertFile(dir.path, 'a.shn', flac)).rejects.toThrow(
      '“a.flac” is already in the folder.'
    )
    expect(await readFile(join(dir.path, 'a.flac'), 'utf8')).toBe('mine')
  })

  it('doesn’t replace a file that appears while converting', async () => {
    await dir.put('a.shn', makeShn(tone(20000)))
    const converting = convertFile(dir.path, 'a.shn', flac)
    // Wait for ffmpeg to start writing, then put a file where the result would go.
    while (!(await readdir(dir.path)).some((n) => n.startsWith('.setscribe-convert-'))) {
      await new Promise((r) => setTimeout(r, 1))
    }
    await dir.put('a.flac', 'mine')
    await expect(converting).rejects.toThrow('“a.flac” is already in the folder.')
    expect(await readFile(join(dir.path, 'a.flac'), 'utf8')).toBe('mine')
    expect((await readdir(dir.path)).sort()).toEqual(['a.flac', 'a.shn'])
  })

  it('reports a file ffmpeg can’t read, and leaves nothing behind', async () => {
    await dir.put('a.shn', 'not audio')
    await expect(convertFile(dir.path, 'a.shn', flac)).rejects.toThrow()
    expect(await readdir(dir.path)).toEqual(['a.shn'])
  })

  it('stops when cancelled, leaving nothing behind', async () => {
    await dir.put('a.shn', makeShn(samples))
    await expect(
      convertFile(dir.path, 'a.shn', flac, { signal: AbortSignal.abort() })
    ).rejects.toBeInstanceOf(CancelledError)
    expect(await readdir(dir.path)).toEqual(['a.shn'])
  })

  it('writes into another folder, leaving the original’s folder untouched', async () => {
    await dir.put('cd/a.wav', makeWav(samples))
    const out = join(dir.path, 'out')
    await mkdir(out)
    expect(await convertFile(join(dir.path, 'cd'), 'a.wav', flac, { into: out })).toBe('a.flac')
    expect(await pcmMd5(join(out, 'a.flac'))).toBe(md5)
    expect(await readdir(join(dir.path, 'cd'))).toEqual(['a.wav'])
    expect(await readdir(out)).toEqual(['a.flac'])
  })

  it('never replaces a file in the other folder, and leaves nothing there on failure', async () => {
    await dir.put('cd/a.wav', makeWav(samples))
    await dir.put('cd/b.wav', 'not audio')
    await dir.put('out/a.flac', 'mine')
    const out = join(dir.path, 'out')
    await expect(convertFile(join(dir.path, 'cd'), 'a.wav', flac, { into: out })).rejects.toThrow(
      '“a.flac” is already in the folder.'
    )
    await expect(convertFile(join(dir.path, 'cd'), 'b.wav', flac, { into: out })).rejects.toThrow()
    expect(await readdir(out)).toEqual(['a.flac'])
    expect(await readFile(join(out, 'a.flac'), 'utf8')).toBe('mine')
  })
})
