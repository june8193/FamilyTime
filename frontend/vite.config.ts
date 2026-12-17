import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { appMetadataPlugin } from './src/utils/appMetadataPlugin.ts'

export default defineConfig({
  plugins: [react(), tailwindcss(), appMetadataPlugin()],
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
