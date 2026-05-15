import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5180,
    strictPort: true,
    allowedHosts: ['vibe-arena.dev', 'localhost'],
    hmr: {
      host: 'vibe-arena.dev',
      protocol: 'wss'
    },
    proxy: {
      // Forward all `/api/*` calls to the FastAPI backend on the same host.
      // This sidesteps CORS in dev and keeps the frontend using relative URLs.
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        ws: true,
      }
    }
  }
})
