// Tudo que é próprio desta cópia do projeto: nome, portas, banco, anexos e processos.
// O estado fica em .balcao/ (fora do Git), então duas worktrees nunca dividem nada.
import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'))
export const STATE_DIR = path.join(ROOT, '.balcao')
const STATE_FILE = path.join(STATE_DIR, 'copia.json')

const hash = createHash('sha256').update(ROOT).digest('hex')
export const ID = `balcao-${hash.slice(0, 10)}`
const DB_NAME = `balcao_${hash.slice(0, 10)}`

const FIRST_PORT = 20000
const SLOTS = 1000 // de 10 em 10: 20000 a 29999, abaixo das portas efêmeras do Linux e do macOS

function fail(message) {
  console.error(`\nErro: ${message}`)
  process.exit(1)
}

export function run(command, args, { cwd = ROOT, env = {}, quiet = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', quiet ? 'pipe' : 'inherit', quiet ? 'pipe' : 'inherit'],
    encoding: 'utf8',
  })
  if (result.error?.code === 'ENOENT') fail(`comando "${command}" não encontrado. Os pré-requisitos estão no README.md.`)
  if (result.status !== 0) {
    if (quiet) console.error(`${result.stdout}${result.stderr}`)
    fail(`"${command} ${args.join(' ')}" terminou com código ${result.status}.`)
  }
  return result.stdout ?? ''
}

/** Como run(), mas sem bloquear, para o que pode andar em paralelo. */
export function runAsync(command, args, cwd) {
  return new Promise((resolve) => {
    execFile(command, args, { cwd, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) fail(`"${command} ${args.join(' ')}" falhou em ${cwd}:\n${stdout}${stderr}`)
      resolve()
    })
  })
}

function listen(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer()
    // Sem IPv6 na máquina, o endereço "::" não existe e não há com quem conflitar.
    server.once('error', (err) => resolve(err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL'))
    server.listen({ port, host }, () => server.close(() => resolve(true)))
  })
}

async function isFree(port) {
  for (const host of ['127.0.0.1', '0.0.0.0', '::1', '::']) if (!(await listen(port, host))) return false
  return true
}

/** O bloco de portas sai do caminho da cópia; se estiver ocupado, tenta os seguintes. */
async function choosePorts() {
  const start = parseInt(hash.slice(0, 8), 16) % SLOTS
  for (let i = 0; i < SLOTS; i++) {
    const base = FIRST_PORT + ((start + i) % SLOTS) * 10
    const ports = { api: base, web: base + 1, db: base + 2 }
    if ((await Promise.all(Object.values(ports).map(isFree))).every(Boolean)) return ports
  }
  return fail(`nenhuma porta livre entre ${FIRST_PORT} e ${FIRST_PORT + SLOTS * 10}.`)
}

export function readState() {
  if (!existsSync(STATE_FILE)) return null
  const state = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
  // Pasta copiada com .balcao/ dentro: o estado é da outra cópia.
  return state.id === ID ? state : null
}

export function saveState(state) {
  mkdirSync(STATE_DIR, { recursive: true })
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`)
}

export function databaseRunning() {
  const names = run('docker', ['ps', '--filter', `label=com.docker.compose.project=${ID}`, '--format', '{{.Names}}'], { quiet: true })
  return names.trim() !== ''
}

/** Estado da cópia. Mantém as portas da última subida, a não ser que outro programa as tenha ocupado. */
export async function prepareState() {
  const state = readState() ?? { id: ID, processes: {}, installed: {} }
  const mine = {
    api: isRunning('api', state),
    web: isRunning('web', state),
    db: databaseRunning(),
  }
  const available = async (name) => mine[name] || (await isFree(state.ports[name]))
  if (!state.ports || !(await Promise.all(Object.keys(mine).map(available))).every(Boolean)) {
    if (Object.values(mine).some(Boolean)) {
      await stopAll(state)
      compose(['down'], state.ports)
    }
    state.ports = await choosePorts()
  }
  saveState(state)
  return state
}

export function settings({ ports }) {
  const database = (name) => `postgresql://balcao:balcao@localhost:${ports.db}/${name}`
  return {
    apiUrl: `http://localhost:${ports.api}`,
    webUrl: `http://localhost:${ports.web}`,
    dbName: DB_NAME,
    dbUrl: database(DB_NAME),
    dbTestUrl: database('balcao_test'),
    uploads: path.join(STATE_DIR, 'uploads'),
  }
}

export function compose(args, ports) {
  const env = { BALCAO_DB_NAME: DB_NAME, BALCAO_DB_PORT: String(ports?.db ?? 0), COMPOSE_PROJECT_NAME: ID, COMPOSE_FILE: '' }
  return run('docker', ['compose', '-p', ID, '-f', path.join(ROOT, 'docker-compose.yml'), ...args], { env, quiet: true })
}

// Cada serviço nasce líder do próprio grupo e com "<ID>:<serviço>" na linha de comando. O pid sozinho não
// serve: depois de reiniciar a máquina ele pode ser de outro programa.
export const mark = (name) => `${ID}:${name}`

function groupMembers(name, state) {
  const pgid = state.processes[name]
  if (!pgid) return []
  return run('ps', ['-axww', '-o', 'pid=,pgid=,stat=,command='], { quiet: true })
    .split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/))
    .filter((m) => m && Number(m[2]) === pgid && !m[3].startsWith('Z'))
    .map((m) => ({ pid: Number(m[1]), command: m[4] }))
}

const isMine = (name, members) => members.some((p) => p.command.includes(mark(name)))

export function isRunning(name, state) {
  const members = groupMembers(name, state)
  return isMine(name, members) && members.some((p) => p.pid === state.processes[name])
}

export async function stop(name, state) {
  const alive = () => isMine(name, groupMembers(name, state))
  const signal = (type) => {
    try {
      process.kill(-state.processes[name], type)
    } catch (err) {
      if (err.code !== 'ESRCH') throw err
    }
  }
  if (alive()) {
    signal('SIGTERM')
    for (let i = 0; i < 25 && alive(); i++) await sleep(200)
    if (alive()) signal('SIGKILL')
    for (let i = 0; i < 25 && alive(); i++) await sleep(200)
    if (alive()) fail(`não consegui encerrar "${name}" (grupo ${state.processes[name]}).`)
  }
  delete state.processes[name]
  saveState(state)
}

export async function stopAll(state) {
  await Promise.all(['web', 'worker', 'api'].map((name) => stop(name, state)))
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export { fail }
