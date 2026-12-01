// Small audio files for the conversion tests: a canonical WAV, and the same
// audio as Shorten (.shn), which ffmpeg can read but not write.
//
// The Shorten writer emits version 2 streams with the simplest blocks
// (DIFF0: each sample Rice-coded as is, no running mean), which is enough for
// any Shorten decoder to read.

/** 16-bit little-endian stereo PCM of a short tone, interleaved. */
export function tone(frames = 1000, channels = 2): Int16Array {
  const samples = new Int16Array(frames * channels)
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      samples[i * channels + c] = Math.round(8000 * Math.sin((i * (c + 1) * Math.PI) / 50))
    }
  }
  return samples
}

/**
 * Builds the canonical 44-byte WAV header for 16-bit PCM.
 *
 * @param dataBytes - Size of the PCM data.
 * @param channels - Channel count.
 * @param sampleRate - Samples per second.
 * @returns The header.
 */
function wavHeader(dataBytes: number, channels: number, sampleRate: number): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0, 'ascii')
  h.writeUInt32LE(36 + dataBytes, 4)
  h.write('WAVE', 8, 'ascii')
  h.write('fmt ', 12, 'ascii')
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20)
  h.writeUInt16LE(channels, 22)
  h.writeUInt32LE(sampleRate, 24)
  h.writeUInt32LE(sampleRate * channels * 2, 28)
  h.writeUInt16LE(channels * 2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36, 'ascii')
  h.writeUInt32LE(dataBytes, 40)
  return h
}

/**
 * The PCM bytes of some samples, as a WAV file's data chunk holds them.
 *
 * @param samples - Interleaved 16-bit samples.
 * @returns Little-endian bytes.
 */
export function pcmBytes(samples: Int16Array): Buffer {
  const out = Buffer.alloc(samples.length * 2)
  samples.forEach((s, i) => out.writeInt16LE(s, i * 2))
  return out
}

/**
 * Makes a 16-bit PCM WAV file.
 *
 * @param samples - Interleaved samples.
 * @param channels - Channel count.
 * @param sampleRate - Samples per second.
 * @returns The file.
 */
export function makeWav(samples = tone(), channels = 2, sampleRate = 44100): Buffer {
  const data = pcmBytes(samples)
  return Buffer.concat([wavHeader(data.length, channels, sampleRate), data])
}

/** Writes bits most significant first. */
class BitWriter {
  private bytes: number[] = []
  private current = 0
  private used = 0

  bit(b: number): void {
    this.current = (this.current << 1) | b
    if (++this.used === 8) {
      this.bytes.push(this.current)
      this.current = 0
      this.used = 0
    }
  }

  bits(value: number, count: number): void {
    for (let i = count - 1; i >= 0; i--) this.bit(Math.floor(value / 2 ** i) % 2)
  }

  /** Shorten's unsigned code: the high part in unary (zeros, then a one), then `k` low bits. */
  uvar(value: number, k: number): void {
    const high = Math.floor(value / 2 ** k)
    for (let i = 0; i < high; i++) this.bit(0)
    this.bit(1)
    this.bits(value % 2 ** k, k)
  }

  /** Shorten's signed code: zig-zag, then `uvar` with one more low bit. */
  svar(value: number, k: number): void {
    this.uvar(value >= 0 ? value * 2 : -value * 2 - 1, k + 1)
  }

  /** Shorten's ULONG (version 1 and later): the width as a uvar(2), then the value in that width. */
  ulong(value: number): void {
    const width = value === 0 ? 0 : Math.floor(Math.log2(value)) + 1
    this.uvar(width, 2)
    this.uvar(value, width)
  }

  done(): Buffer {
    while (this.used !== 0) this.bit(0)
    return Buffer.from(this.bytes)
  }
}

const FN_DIFF0 = 0
const FN_QUIT = 4
const FN_BLOCKSIZE = 5
const FN_VERBATIM = 9
const TYPE_S16LH = 5

/**
 * Makes a Shorten file of 16-bit little-endian PCM, with a WAV header
 * embedded as the decoders expect.
 *
 * @param samples - Interleaved samples.
 * @param channels - Channel count.
 * @param sampleRate - Samples per second.
 * @param blockSize - Samples per channel in each block (the last one may be shorter).
 * @returns The file.
 */
export function makeShn(
  samples = tone(),
  channels = 2,
  sampleRate = 44100,
  blockSize = 256
): Buffer {
  const frames = samples.length / channels
  const w = new BitWriter()
  w.ulong(TYPE_S16LH)
  w.ulong(channels)
  w.ulong(blockSize)
  w.ulong(0) // no LPC
  w.ulong(0) // no running mean
  w.ulong(0) // no bytes to skip
  const header = wavHeader(samples.length * 2, channels, sampleRate)
  w.uvar(FN_VERBATIM, 2)
  w.uvar(header.length, 5)
  for (const byte of header) w.uvar(byte, 8)
  let size = blockSize
  for (let start = 0; start < frames; start += size) {
    const n = Math.min(size, frames - start)
    if (n !== size) {
      w.uvar(FN_BLOCKSIZE, 2)
      w.ulong(n)
      size = n
    }
    for (let c = 0; c < channels; c++) {
      const block = Array.from({ length: n }, (_, i) => samples[(start + i) * channels + c])
      const mean = block.reduce((s, v) => s + Math.abs(v), 0) / n
      const k = mean < 1 ? 0 : Math.min(30, Math.floor(Math.log2(mean)))
      w.uvar(FN_DIFF0, 2)
      w.uvar(k, 3)
      for (const v of block) w.svar(v, k)
    }
  }
  w.uvar(FN_QUIT, 2)
  return Buffer.concat([Buffer.from('ajkg', 'ascii'), Buffer.from([2]), w.done()])
}
