import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { buildDefines } from './scripts/build-info.mjs'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    define: buildDefines(),
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    css: {
      // Component styles are CSS Modules; use them as styles.camelCaseName.
      modules: { localsConvention: 'camelCaseOnly' }
    },
    plugins: [react()]
  }
})
