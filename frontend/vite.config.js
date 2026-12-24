import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const isCapacitor = process.env.CAPACITOR_BUILD === '1'

export default defineConfig(
  isCapacitor
    ? {
        root: 'app',
        base: './',
        plugins: [react()],
        build: {
          outDir: '../dist-mobile',
          emptyOutDir: true,
        },
      }
    : {
        base: process.env.VITE_BASE || '/',
        plugins: [react()],
        server: {
          proxy: {
            '/api/v1/auth': {
              target: 'http://127.0.0.1:8081',
              changeOrigin: true,
            },
            '/api/v1/vault': {
              target: 'http://127.0.0.1:8081',
              changeOrigin: true,
            },
            '/api/v1/account': {
              target: 'http://127.0.0.1:8081',
              changeOrigin: true,
            },
            '/api/v1/blobs': {
              target: 'http://127.0.0.1:8081',
              changeOrigin: true,
            },
          },
        },
        build: { rolldownOptions: { input: ['index.html', 'app/index.html'] } },
      },
)
