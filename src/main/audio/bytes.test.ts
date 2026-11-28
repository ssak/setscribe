import { describe, expect, it } from 'vitest'
import { u16, u32, u8 } from './bytes'

describe('byte helpers', () => {
  it('encode big-endian unsigned integers', () => {
    expect([...u8(0x1ff)]).toEqual([0xff])
    expect([...u16(0x1234)]).toEqual([0x12, 0x34])
    expect([...u32(0x12345678)]).toEqual([0x12, 0x34, 0x56, 0x78])
  })

  it('reject values out of range', () => {
    expect(() => u16(0x10000)).toThrow(RangeError)
    expect(() => u32(-1)).toThrow(RangeError)
  })
})
