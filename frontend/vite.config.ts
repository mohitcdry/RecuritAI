import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { '/api': 'http://api:8000' },
    // Docker on Windows does not report file changes, so Vite has to look for them.
    watch: { usePolling: true, interval: 1000 },
  },
})
