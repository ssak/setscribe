import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { buildDefines } from './scripts/build-info.mjs'

export default defineConfig({
  plugins: [react()],
  define: buildDefines(),
  css: { modules: { localsConvention: 'camelCaseOnly' } },
  resolve: {
    alias: { '@renderer': resolve('src/renderer/src') }
  },
  test: {
    // Main/shared tests run in Node; renderer tests opt into jsdom with a
    // `// @vitest-environment jsdom` comment at the top of the file.
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'],
    setupFiles: ['src/renderer/src/test-utils/setup.ts'],
    restoreMocks: true,
    // Process CSS Modules but keep class names unscoped, so tests can check
    // state classes like "changed" or "unpaired" by name.
    css: { include: /\.module\.css$/, modules: { classNameStrategy: 'non-scoped' } },
    unstubEnvs: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/*.d.ts',
        'src/**/test-utils/**',
        'src/renderer/src/main.tsx'
      ],
      // Fail the run if coverage slips below today's level (rounded down).
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 95 }
    }
  }
})
