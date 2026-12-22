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
        plugins: [react()],
        build: { rolldownOptions: { input: ['index.html', 'app/index.html'] } },
      },
)
