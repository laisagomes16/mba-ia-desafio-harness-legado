// Sobe esta cópia do Balcão: dependências, banco, migrations, seed, API, worker e front.
// Pode rodar de novo a qualquer momento: o que já está no ar continua, o que falta sobe.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import {
  ID, ROOT, STATE_DIR, compose, databaseRunning, fail, isRunning, mark, prepareState, run, runAsync, saveState, settings, sleep, stop, stopAll,
} from './lib/copia.mjs'

const [major] = process.versions.node.split('.').map(Number)
if (major < 22) fail(`o Balcão precisa do Node 22 ou superior (este é o ${process.versions.node}).`)
if (process.platform === 'win32') fail('no Windows, rode dentro do WSL.')

const step = (text) => console.log(`- ${text}`)
const digest = (...files) => {
  const hash = createHash('sha256').update(process.version)
  for (const file of files) hash.update(readFileSync(path.join(ROOT, file)))
  return hash.digest('hex')
}

run('docker', ['info', '--format', '{{.ServerVersion}}'], { quiet: true })
const state = await prepareState()
const config = settings(state)

// O hook fica versionado em .githooks/. O caminho relativo vale para todas as worktrees.
if (existsSync(path.join(ROOT, '.git'))) run('git', ['config', 'core.hooksPath', '.githooks'], { quiet: true })

// npm ci: instala o que está no lockfile, sem reescrevê-lo.
const outdated = ['.', 'api', 'web']
  .map((dir) => ({ dir, wanted: digest(path.join(dir, 'package.json'), path.join(dir, 'package-lock.json')) }))
  .filter(({ dir, wanted }) => state.installed[dir] !== wanted || !existsSync(path.join(ROOT, dir, 'node_modules')))
if (outdated.length > 0) {
  step(`instalando dependências (${outdated.map(({ dir }) => (dir === '.' ? 'raiz' : `${dir}/`)).join(', ')})`)
  await stopAll(state)
  const flags = ['--no-audit', '--no-fund', '--loglevel=error', '--include=dev']
  await Promise.all(outdated.map(({ dir }) => runAsync('npm', ['ci', ...flags], path.join(ROOT, dir))))
  for (const { dir, wanted } of outdated) state.installed[dir] = wanted
  if (outdated.some(({ dir }) => dir === 'api')) delete state.installed.prisma
  saveState(state)
}

// Só o modo da IA pode ser trocado, em api/.env. O resto é da cópia e não vem de fora.
const overridesFile = path.join(ROOT, 'api/.env')
const overrides = existsSync(overridesFile) ? parseEnv(readFileSync(overridesFile, 'utf8')) : {}
const apiEnv = {
  DATABASE_URL: config.dbUrl,
  DATABASE_URL_TEST: config.dbTestUrl,
  PORT: String(state.ports.api),
  WEB_ORIGIN: config.webUrl,
  UPLOAD_DIR: config.uploads,
  JWT_SECRET: 'dev-secret',
  NODE_ENV: 'development',
  AI_MODE: overrides.AI_MODE || 'fake',
  OPENAI_API_KEY: overrides.OPENAI_API_KEY || '',
  TRIAGE_INTERVAL_MS: '2000',
}
mkdirSync(config.uploads, { recursive: true })
const envText = Object.entries(apiEnv).map(([key, value]) => `${key}='${value}'\n`).join('')
const envFile = path.join(STATE_DIR, 'api.env')
if (!existsSync(envFile) || readFileSync(envFile, 'utf8') !== envText) await stopAll(state)
writeFileSync(envFile, envText)

if (!databaseRunning()) step('subindo o Postgres')
compose(['up', '-d', '--wait', '--wait-timeout', '120'], state.ports)

const api = path.join(ROOT, 'api')
const prisma = path.join(api, 'node_modules/prisma/build/index.js')
const schema = digest('api/prisma/schema.prisma')
if (state.installed.prisma !== schema) {
  step('gerando o Prisma Client')
  await stop('api', state)
  await stop('worker', state)
  run(process.execPath, [prisma, 'generate'], { cwd: api, env: apiEnv, quiet: true })
  state.installed.prisma = schema
  saveState(state)
}
step('aplicando migrations e seed')
run(process.execPath, [prisma, 'migrate', 'deploy'], { cwd: api, env: apiEnv, quiet: true })
run(process.execPath, [path.join(api, 'node_modules/tsx/dist/cli.mjs'), 'prisma/seed.ts'], { cwd: api, env: apiEnv, quiet: true })

const tsx = path.join(api, 'node_modules/tsx/dist/cli.mjs')
const services = {
  api: { cwd: api, env: apiEnv, args: [tsx, 'watch', '--clear-screen=false', 'src/main.ts', mark('api')], url: `${config.apiUrl}/api/health` },
  worker: { cwd: api, env: apiEnv, args: [tsx, 'watch', '--clear-screen=false', 'src/jobs/triage-worker.ts', mark('worker')], ready: 'worker de triagem rodando' },
  web: {
    cwd: path.join(ROOT, 'web'),
    env: { VITE_API_URL: config.apiUrl },
    args: [path.join(ROOT, 'web/node_modules/vite/bin/vite.js'), '--port', String(state.ports.web), '--strictPort', '--', mark('web')],
    url: config.webUrl,
  },
}
const logFile = (name) => path.join(STATE_DIR, `${name}.log`)

async function responds(url) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok
  } catch {
    return false
  }
}

async function waitFor(name, { url, ready }) {
  for (let i = 0; i < 240; i++) {
    const log = readFileSync(logFile(name), 'utf8')
    if (!isRunning(name, state) || log.includes('EADDRINUSE')) break
    if (url ? await responds(url) : log.includes(ready)) return
    await sleep(250)
  }
  const tail = readFileSync(logFile(name), 'utf8').trim().split('\n').slice(-20).join('\n')
  await stop(name, state)
  fail(`"${name}" não subiu. Fim do log (${logFile(name)}):\n${tail}`)
}

for (const [name, service] of Object.entries(services)) {
  // No ar, mas sem responder: sobe de novo.
  if (isRunning(name, state) && (!service.url || (await responds(service.url)))) continue
  await stop(name, state)
  step(`subindo ${name}`)
  const log = openSync(logFile(name), 'w')
  const child = spawn(process.execPath, service.args, {
    cwd: service.cwd,
    env: { ...process.env, ...service.env },
    detached: true,
    stdio: ['ignore', log, log],
  })
  closeSync(log)
  child.unref()
  state.processes[name] = child.pid
  saveState(state)
  await waitFor(name, service)
}

console.log(`
Balcão no ar (${ID})
  Front:   ${config.webUrl}
  API:     ${config.apiUrl}
  Banco:   ${config.dbName} em ${config.dbUrl}
  Anexos:  ${config.uploads}
  Logs:    ${STATE_DIR}/{api,worker,web}.log
  IA:      ${apiEnv.AI_MODE}

Derrubar: npm run down`)
