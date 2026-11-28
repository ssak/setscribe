// A small, structurally valid raw ADTS AAC stream for tests. The audio is
// random bytes in ADTS frames: tag writers never decode audio.

import { randomBytes } from 'node:crypto'

// ---------------------------------------------------------------------------
// AAC: raw ADTS stream, AAC-LC, 44.1 kHz, stereo.
// ---------------------------------------------------------------------------

/**
 * Builds a small raw AAC stream: ADTS frames (AAC-LC, 44.1 kHz, stereo)
 * filled with random bytes.
 *
 * @param frames - Number of frames.
 * @returns The file, and its audio (the same bytes, since there are no tags).
 */
export function makeAdts(frames = 20): { file: Buffer; audio: Buffer } {
  const length = 200
  const parts: Buffer[] = []
  for (let i = 0; i < frames; i++) {
    const f = randomBytes(length)
    f[0] = 0xff
    f[1] = 0xf1 // MPEG-4, layer 0, no CRC
    f[2] = (1 << 6) | (4 << 2) // AAC-LC, 44.1 kHz
    f[3] = (2 << 6) | ((length >> 11) & 0x3) // 2 channels
    f[4] = (length >> 3) & 0xff
    f[5] = ((length & 0x7) << 5) | 0x1f
    f[6] = 0xfc
    parts.push(f)
  }
  const audio = Buffer.concat(parts)
  return { file: audio, audio }
}
