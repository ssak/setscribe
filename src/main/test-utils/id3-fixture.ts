// ID3 tags as other software writes them, for testing how we read them.

/**
 * Encodes an ID3v2 "syncsafe" integer: 7 bits per byte, top bit always 0.
 *
 * @param n - The value.
 * @returns 4 bytes.
 */
const syncsafe = (n: number): Buffer =>
  Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f])

/**
 * Builds an ID3v2.3 or v2.4 tag the way other software writes it, to test reading.
 *
 * @param version - 3 or 4.
 * @param frames - [frame id, text] pairs, e.g. ["TYER", "1977"]; text is ISO-8859-1 (v2.3) or UTF-8 (v2.4).
 * @returns The tag's bytes, to put in front of the audio.
 */
export function id3(version: 3 | 4, frames: [string, string][]): Buffer {
  const body = Buffer.concat(
    frames.map(([id, text]) => {
      const data = Buffer.concat([
        Buffer.from([version === 4 ? 3 : 0]),
        Buffer.from(text, version === 4 ? 'utf8' : 'latin1')
      ])
      const size = Buffer.alloc(4)
      if (version === 4) syncsafe(data.length).copy(size)
      else size.writeUInt32BE(data.length)
      return Buffer.concat([Buffer.from(id, 'latin1'), size, Buffer.alloc(2), data])
    })
  )
  return Buffer.concat([
    Buffer.from('ID3'),
    Buffer.from([version, 0, 0]),
    syncsafe(body.length),
    body
  ])
}

/**
 * Builds a 128-byte ID3v1 tag with only a title.
 *
 * @param title - The title (up to 30 characters).
 * @returns The tag's bytes, to put after the audio.
 */
export function id3v1(title: string): Buffer {
  const b = Buffer.alloc(128)
  b.write('TAG', 0, 'latin1')
  b.write(title, 3, 'latin1')
  b[127] = 255
  return b
}
