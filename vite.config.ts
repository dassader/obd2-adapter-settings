import { brotliCompressSync, gzipSync } from 'node:zlib'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The board loads the same public bundle inside its isolated Apps frame.
// A classic script also works on a plain static host without module CORS headers.
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'compress-apps',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const app = bundle['settings.js']
        if (app?.type !== 'chunk') {
          this.error('Missing Apps bundle')
        }
        this.emitFile({
          type: 'asset',
          fileName: 'settings.js.br',
          source: brotliCompressSync(app.code),
        })
        this.emitFile({
          type: 'asset',
          fileName: 'settings.js.gz',
          source: gzipSync(app.code, { level: 9 }),
        })
      },
    },
  ],
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'settings.js',
        assetFileNames: '[name][extname]',
      },
    },
  },
})
