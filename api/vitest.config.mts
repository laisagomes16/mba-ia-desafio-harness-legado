import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // O bcrypt passa dos 5s padrão numa máquina ocupada (ex.: duas cópias e os gates ao mesmo tempo).
    testTimeout: 30_000,
    // Os testes unitários não usam banco nem rede. Estes valores só satisfazem api/src/config/env.ts
    // e fazem o resultado não depender do ambiente de quem roda.
    env: {
      DATABASE_URL: 'postgresql://teste-unitario-nao-usa-banco',
      PORT: '1',
      WEB_ORIGIN: 'http://front.teste',
      UPLOAD_DIR: 'anexos-de-teste',
      AI_MODE: 'fake',
      OPENAI_API_KEY: '',
    },
  },
})
