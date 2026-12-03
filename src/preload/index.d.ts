// Declares `window.api`, the preload bridge, for the page's code.

import type { Api } from './index'

declare global {
  interface Window {
    api: Api
  }
}
