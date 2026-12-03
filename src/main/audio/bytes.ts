// Big-endian unsigned integers, as MP4 boxes store them.

/**
 * Encodes one byte.
 *
 * @param value - The value (the low 8 bits are used).
 * @returns 1 byte.
 */
export function u8(value: number): Buffer {
  return Buffer.from([value & 0xff])
}

/**
 * Encodes a 16-bit big-endian unsigned integer.
 *
 * @param value - The value.
 * @returns 2 bytes.
 */
export function u16(value: number): Buffer {
  const bytes = Buffer.alloc(2)
  bytes.writeUInt16BE(value)
  return bytes
}

/**
 * Encodes a 32-bit big-endian unsigned integer.
 *
 * @param value - The value.
 * @returns 4 bytes.
 */
export function u32(value: number): Buffer {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(value)
  return bytes
}
