import { z } from 'zod'

// Sem valor padrão para o que é endereço (banco, porta, front, anexos): um padrão fixo faria
// duas cópias do projeto dividirem o mesmo recurso sem ninguém perceber.
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive(),
  WEB_ORIGIN: z.string().min(1),
  UPLOAD_DIR: z.string().min(1),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  JWT_SECRET: z.string().min(1).default('dev-secret'),
  AI_MODE: z.enum(['fake', 'openai']).default('fake'),
  OPENAI_API_KEY: z.string().optional(),
  TRIAGE_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
  throw new Error(`Configuração inválida (${problems}). Suba o ambiente com "npm run up" na raiz do projeto.`)
}

export const env = parsed.data
