import { describe, expect, it } from 'vitest'
import { isWsl } from './platform'

describe('isWsl', () => {
  it('spots WSL from its environment variable or a Microsoft kernel', () => {
    expect(isWsl('linux', { WSL_DISTRO_NAME: 'Ubuntu' }, '6.6.0')).toBe(true)
    expect(isWsl('linux', {}, '6.6.87.2-microsoft-standard-WSL2')).toBe(true)
  })

  it('isn’t fooled by plain Linux, or by Windows and macOS', () => {
    expect(isWsl('linux', {}, '6.8.0-generic')).toBe(false)
    expect(isWsl('win32', { WSL_DISTRO_NAME: 'Ubuntu' }, 'microsoft')).toBe(false)
    expect(isWsl('darwin', {}, '24.0.0')).toBe(false)
  })

  it('checks this system by default', () => {
    expect(typeof isWsl()).toBe('boolean')
  })
})
