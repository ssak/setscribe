// The system notification and taskbar flash for a finished rip.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  const created: FakeNotification[] = []
  class FakeNotification {
    static isSupported = vi.fn(() => true)
    handlers = new Map<string, () => void>()
    show = vi.fn()
    constructor(public options: { title: string; body: string }) {
      created.push(this)
    }
    on(event: string, fn: () => void): void {
      this.handlers.set(event, fn)
    }
  }
  return { created, FakeNotification }
})

vi.mock('electron', () => ({ Notification: m.FakeNotification }))

import { notifyConverted } from './notify'

/**
 * Makes a fake window.
 *
 * @param state - Whether it's focused, minimized or destroyed.
 * @returns The window, with mocked methods.
 */
function fakeWindow(state: { focused?: boolean; minimized?: boolean; destroyed?: boolean } = {}) {
  return {
    isDestroyed: vi.fn(() => state.destroyed ?? false),
    isFocused: vi.fn(() => state.focused ?? false),
    isMinimized: vi.fn(() => state.minimized ?? false),
    flashFrame: vi.fn(),
    restore: vi.fn(),
    focus: vi.fn(),
    webContents: { send: vi.fn() }
  }
}

type Win = Parameters<typeof notifyConverted>[0]

beforeEach(() => {
  m.created.length = 0
  m.FakeNotification.isSupported.mockReturnValue(true)
})

describe('notifyConverted', () => {
  it('shows nothing while the window is focused, closed or gone', () => {
    const focused = fakeWindow({ focused: true })
    notifyConverted(focused as unknown as Win, '/music/gd77-05-08')
    notifyConverted(fakeWindow({ destroyed: true }) as unknown as Win, '/music/gd77-05-08')
    notifyConverted(null, '/music/gd77-05-08')
    expect(focused.flashFrame).not.toHaveBeenCalled()
    expect(m.created).toHaveLength(0)
  })

  it('flashes the taskbar button and shows a notification for each finished rip', () => {
    const win = fakeWindow()
    notifyConverted(win as unknown as Win, '/music/gd77-05-08')
    notifyConverted(win as unknown as Win, '/music/gd77-05-09')
    expect(win.flashFrame).toHaveBeenCalledWith(true)
    expect(m.created.map((n) => n.options)).toEqual([
      { title: 'SetScribe', body: '“gd77-05-08” is ready to tag.' },
      { title: 'SetScribe', body: '“gd77-05-09” is ready to tag.' }
    ])
    expect(m.created.every((n) => n.show.mock.calls.length === 1)).toBe(true)
  })

  it('brings the window forward and asks the page to open the folder when clicked', () => {
    const win = fakeWindow({ minimized: true })
    notifyConverted(win as unknown as Win, '/music/gd77-05-08')
    m.created[0].handlers.get('click')!()
    expect(win.restore).toHaveBeenCalled()
    expect(win.focus).toHaveBeenCalled()
    expect(win.webContents.send).toHaveBeenCalledWith('audio:open-converted', '/music/gd77-05-08')
  })

  it('does nothing on a click once the window is gone, or once closed', () => {
    const win = fakeWindow()
    notifyConverted(win as unknown as Win, '/music/a')
    notifyConverted(win as unknown as Win, '/music/b')
    m.created[0].handlers.get('close')!()
    win.isDestroyed.mockReturnValue(true)
    m.created[1].handlers.get('click')!()
    expect(win.focus).not.toHaveBeenCalled()
    expect(win.webContents.send).not.toHaveBeenCalled()
  })

  it('only flashes where notifications aren’t supported', () => {
    m.FakeNotification.isSupported.mockReturnValue(false)
    const win = fakeWindow()
    notifyConverted(win as unknown as Win, '/music/gd77-05-08')
    expect(win.flashFrame).toHaveBeenCalledWith(true)
    expect(m.created).toHaveLength(0)
  })

  it('focuses a window that isn’t minimized without restoring it', () => {
    const win = fakeWindow()
    notifyConverted(win as unknown as Win, '/music/gd77-05-08')
    m.created[0].handlers.get('click')!()
    expect(win.restore).not.toHaveBeenCalled()
    expect(win.focus).toHaveBeenCalled()
  })
})
