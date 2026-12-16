import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  server: { proxy: { '/api/v1': { target: 'http://127.0.0.1:8000', bypass: request => request.url === '/api/v1/manifest.json' ? '/api/v1/manifest.json' : undefined } } },
  plugins: [react()],
  build: { rolldownOptions: { input: ['index.html', 'app/index.html'] } },
})
