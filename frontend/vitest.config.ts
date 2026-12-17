import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { appMetadataPlugin } from './src/utils/appMetadataPlugin.ts'

export default defineConfig({
  plugins: [react(), tailwindcss(), appMetadataPlugin()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
