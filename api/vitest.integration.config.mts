import { defineConfig } from 'vitest/config'

// O .balcao/api.env é gerado pelo "npm run up" e aponta para o Postgres desta cópia.
try {
  process.loadEnvFile('../.balcao/api.env')
} catch {
  // O Knip também carrega este arquivo, inclusive antes da primeira subida.
}

export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.DATABASE_URL_TEST || '',
    },
  },
})
