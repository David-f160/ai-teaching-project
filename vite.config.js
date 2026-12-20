import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' so the built site works from any static folder:
// GitHub Pages project page (/ai-teaching-project/), a subfolder,
// or opening dist/index.html directly.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173 },
  preview: { port: 4173 },
})
