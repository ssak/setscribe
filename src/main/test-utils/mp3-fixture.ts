// A small, structurally valid MP3 for tests. The audio is random bytes in
// MPEG frames: tag writers never decode audio, they only keep it intact.

import { randomBytes } from 'node:crypto'

// ---------------------------------------------------------------------------
// MP3: MPEG-1 Layer III, 128 kbps, 44.1 kHz, stereo frames.
// ---------------------------------------------------------------------------

/**
 * Builds a small MP3: MPEG-1 Layer III frames (128 kbps, 44.1 kHz, stereo)
 * filled with random bytes.
 *
 * @param frames - Number of frames.
 * @returns The file, and its audio (the same bytes, since there are no tags).
 */
export function makeMp3(frames = 20): { file: Buffer; audio: Buffer } {
  const frameLength = 417 // 144 * 128000 / 44100
  const parts: Buffer[] = []
  for (let i = 0; i < frames; i++) {
    const f = randomBytes(frameLength)
    f[0] = 0xff
    f[1] = 0xfb
    f[2] = 0x90
    f[3] = 0x00
    parts.push(f)
  }
  const audio = Buffer.concat(parts)
  return { file: audio, audio }
}
