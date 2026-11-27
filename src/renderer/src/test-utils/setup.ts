import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'

// Unmount React trees between tests (only relevant in jsdom test files).
afterEach(async () => {
  if (typeof document !== 'undefined') {
    const { cleanup } = await import('@testing-library/react')
    cleanup()
  }
})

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
