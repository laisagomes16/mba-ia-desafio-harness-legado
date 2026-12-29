import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Porta e VITE_API_URL vêm do "npm run up", que escolhe os valores de cada cópia.
  server: {
    strictPort: true,
  },
})
