// Regra P4: o lockfile só muda no que a mudança de dependência pede. Imprime as violações em JSON.
// 1. package.json e package-lock.json declaram as mesmas dependências (senão o "npm ci" da subida falha).
// 2. Comparado ao último commit, pacote que ficou na mesma versão não teve a entrada reescrita.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { ROOT } from './lib.mjs'

const KINDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
// Estas mudam de verdade quando outro pacote entra ou sai.
const DERIVED = ['dev', 'optional', 'devOptional']
const violations = []

function lastCommit(file) {
  const { status, stdout } = spawnSync('git', ['show', `HEAD:${file}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return status === 0 ? JSON.parse(stdout) : null
}

const comparable = (entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => !DERIVED.includes(key)))

for (const dir of ['', 'api/', 'web/']) {
  const file = `${dir}package-lock.json`
  const report = (detail) => violations.push({ rule: 'P4', file, detail })
  const manifest = JSON.parse(readFileSync(path.join(ROOT, `${dir}package.json`), 'utf8'))
  const lock = JSON.parse(readFileSync(path.join(ROOT, file), 'utf8'))

  for (const kind of KINDS) {
    const declared = manifest[kind] ?? {}
    const locked = lock.packages[''][kind] ?? {}
    for (const name of new Set([...Object.keys(declared), ...Object.keys(locked)])) {
      if (declared[name] !== locked[name]) report(`${name} (${kind}): package.json diz ${declared[name] ?? 'nada'}, lockfile diz ${locked[name] ?? 'nada'}`)
    }
  }

  const before = lastCommit(file)?.packages ?? {}
  const rewritten = Object.keys(lock.packages).filter((name) => {
    const [old, now] = [before[name], lock.packages[name]]
    return name !== '' && old && old.version === now.version && !isDeepStrictEqual(comparable(old), comparable(now))
  })
  if (rewritten.length > 0) {
    const names = rewritten.slice(0, 3).map((name) => name.replace(/^node_modules\//, '')).join(', ')
    report(`o npm reescreveu ${rewritten.length} pacote(s) que não mudaram de versão (${names}...); devolva essas entradas ao que estava no commit`)
  }
}

console.log(JSON.stringify(violations))
