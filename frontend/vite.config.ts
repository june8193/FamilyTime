import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { appMetadataPlugin } from './src/utils/appMetadataPlugin.ts'

const frontendRoot = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss(), appMetadataPlugin()],
  build: {
    rolldownOptions: {
      input: {
        main: path.resolve(frontendRoot, 'index.html'),
        guide: path.resolve(frontendRoot, 'guide/index.html'),
      },
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8101',
        changeOrigin: true,
      },
      '/auth': {
        target: 'http://localhost:8101',
        changeOrigin: true,
      },
    },
  },
})
