import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const path = (to: string) => fileURLToPath(new URL(to, import.meta.url))

// The static public site. `python -m app.export.pages` adds it to the exported content.
export default defineConfig({
  root: path('./site'),
  // A GitHub Pages project site lives under the repository's name
  base: process.env.SITE_BASE ?? '/troll-explorer/',
  plugins: [react()],
  css: { postcss: path('.') },
  build: { outDir: path('./dist-site'), emptyOutDir: true },
})
