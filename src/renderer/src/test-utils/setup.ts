// Test setup run before every test file: jest-dom matchers, cleanup between
// tests, and stand-ins for what jsdom lacks (scrolling, modal dialogs, media).

import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'

// Unmount React trees between tests (only relevant in jsdom test files).
afterEach(async () => {
  if (typeof document !== 'undefined') {
    const { cleanup } = await import('@testing-library/react')
    cleanup()
  }
})

// jsdom can't scroll (it logs "Not implemented" instead); dragging a track to
// the window's edge scrolls, so stand in with a no-op. Tests can spy on it.
if (typeof window !== 'undefined') {
  window.scrollBy = () => undefined
}

// jsdom doesn't implement modal dialogs; enough of a stand-in for the tests.
if (typeof HTMLDialogElement !== 'undefined') {
  const proto = HTMLDialogElement.prototype
  if (!proto.showModal) {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
  }
  if (!proto.close) {
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open')
    }
  }
}

// jsdom doesn't play media; enough of HTMLMediaElement for the player's tests.
if (typeof HTMLMediaElement !== 'undefined') {
  const proto = HTMLMediaElement.prototype as HTMLMediaElement & { _paused?: boolean }
  Object.defineProperty(proto, 'paused', {
    configurable: true,
    /**
     * Reports whether the element is paused (true until play() is called).
     *
     * @returns True when paused.
     */
    get() {
      return (this as { _paused?: boolean })._paused ?? true
    }
  })
  proto.play = function (this: HTMLMediaElement & { _paused?: boolean }) {
    this._paused = false
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  }
  proto.pause = function (this: HTMLMediaElement & { _paused?: boolean }) {
    this._paused = true
    this.dispatchEvent(new Event('pause'))
  }
  proto.load = function () {}
}
