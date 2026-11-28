// ID3 tags as other software writes them, for testing how we read them.

const syncsafe = (n: number): Buffer =>
  Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f])

/** An ID3v2.3 or v2.4 tag with the given text frames (ISO-8859-1 or UTF-8). */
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

/** A 128-byte ID3v1 tag with a title. */
export function id3v1(title: string): Buffer {
  const b = Buffer.alloc(128)
  b.write('TAG', 0, 'latin1')
  b.write(title, 3, 'latin1')
  b[127] = 255
  return b
}
