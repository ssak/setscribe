// Big-endian unsigned integers, as MP4 boxes store them.

/**
 * Encodes one byte.
 *
 * @param n - The value (the low 8 bits are used).
 * @returns 1 byte.
 */
export function u8(n: number): Buffer {
  return Buffer.from([n & 0xff])
}

/**
 * Encodes a 16-bit big-endian unsigned integer.
 *
 * @param n - The value.
 * @returns 2 bytes.
 */
export function u16(n: number): Buffer {
  const b = Buffer.alloc(2)
  b.writeUInt16BE(n)
  return b
}

/**
 * Encodes a 32-bit big-endian unsigned integer.
 *
 * @param n - The value.
 * @returns 4 bytes.
 */
export function u32(n: number): Buffer {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
