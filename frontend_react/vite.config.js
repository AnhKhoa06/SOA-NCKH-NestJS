import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Tương thích Safari iOS 14/15 (iPhone 7/8/X...): giữ nguyên cú pháp @media (max-width: ...) thay vì (width<=...)
    cssTarget: ['chrome87', 'safari14', 'ios14'],
  },
})
