// Roda todas as verificações, sem parar na primeira falha, e termina com uma linha por violação:
//   <ID da regra> <arquivo> <detalhe>
// Uso: npm run gates            (todas)
//      npm run gates -- G1 G2   (só estas; bom para iterar)
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ROOT, exists, relative } from './lib.mjs'

const RULES = {
  G1: 'zero erro de tipo em api/ e web/ (tsc)',
  G2: 'lint sem erro nem warning, sem supressão (ESLint)',
  G3: 'testes unitários da API passam (Vitest)',
  G4: 'api/src/http/ não importa @prisma/client nem repositories/',
  G5: 'process.env e import.meta.env só na pasta config/',
  G6: 'api/src/services/ não importa express, multer nem http/',
  G7: 'openai só em api/src/integrations/',
  G8: 'web/ não importa nada de api/',
  G9: 'sem import circular em api/src/ e web/src/',
  G10: 'sem arquivo, export ou dependência sem uso (Knip)',
  P1: 'sem endereço fixo (host:porta, porta literal ou /tmp) em api/src/ e web/src/',
  P2: '@prisma/client só em api/src/repositories/',
  P3: 'a documentação para agentes só cita comando e caminho que existem',
  P4: 'o lockfile bate com o package.json e só muda no que precisa',
}

function bin(name) {
  return path.join(ROOT, 'node_modules', ...name)
}

// Folgado de propósito: é para ferramenta travada, não para máquina ocupada.
const TIMEOUT_MS = 300_000

function run(script, args, cwd = ROOT) {
  return new Promise((resolve) => {
    const env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' }
    const child = spawn(process.execPath, [script, ...args], { cwd, env, timeout: TIMEOUT_MS, killSignal: 'SIGKILL' })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (err) => resolve({ code: 1, stdout, stderr: `${stderr}${err.message}` }))
    child.on('close', (code, signal) => {
      if (signal) stderr += `\nmorreu com ${signal} (o limite é ${TIMEOUT_MS / 1000}s)`
      resolve({ code: code ?? 1, stdout, stderr })
    })
  })
}

// Ferramenta que quebra não pode parecer regra cumprida: sem violação lida, a falha vira violação.
function orToolFailure(violations, result, rule, file) {
  if (violations.length > 0 || result.code === 0) return violations
  const reason = `${result.stderr}\n${result.stdout}`.trim().split('\n').slice(0, 15).join('\n    ')
  return [{ rule, file, detail: `a ferramenta falhou (código ${result.code}):\n    ${reason}` }]
}

function parseJson(result) {
  try {
    return JSON.parse(result.stdout)
  } catch {
    return null
  }
}

async function types(project) {
  const result = await run(bin(['typescript', 'bin', 'tsc']), [
    ...['--noEmit', '--pretty', 'false', '-p', project],
    ...['--incremental', '--tsBuildInfoFile', path.join(project, 'node_modules/.cache/gates.tsbuildinfo')],
  ])
  const found = []
  for (const line of result.stdout.split('\n')) {
    const match = line.match(/^(\S.*?)\((\d+),\d+\): error (.*)$/)
    if (match) found.push({ rule: 'G1', file: match[1].replaceAll('\\', '/'), line: match[2], detail: match[3] })
  }
  return orToolFailure(found, result, 'G1', `${project}/tsconfig.json`)
}

async function lint() {
  const result = await run(bin(['eslint', 'bin', 'eslint.js']), ['--format', 'json', '--max-warnings', '0', 'api', 'web'])
  const found = (parseJson(result) ?? []).flatMap((file) =>
    file.messages.map((m) => ({
      rule: 'G2',
      file: relative(file.filePath),
      line: m.line,
      detail: `${m.message.split('\n')[0]} [${m.ruleId ?? 'eslint'}]`,
    })),
  )
  return orToolFailure(found, result, 'G2', 'eslint.config.mjs')
}

async function unitTests() {
  const api = path.join(ROOT, 'api')
  const temp = mkdtempSync(path.join(tmpdir(), 'balcao-gates-'))
  const output = path.join(temp, 'vitest.json')
  const vitest = path.join(api, 'node_modules', 'vitest', 'vitest.mjs')
  const result = await run(vitest, ['run', '--reporter=json', `--outputFile=${output}`, '--allowOnly=false'], api)
  const report = parseJson({ stdout: exists(path.relative(ROOT, output)) ? readFileSync(output, 'utf8') : '' })
  rmSync(temp, { recursive: true, force: true })
  const found = []
  for (const file of report?.testResults ?? []) {
    // Teste pulado não roda, e a regra é que todos rodem e passem.
    const bad = file.assertionResults.filter((t) => t.status !== 'passed')
    if (bad.length === 0 && file.status === 'passed') continue
    const detail = bad.map((t) => `${t.status}: ${t.fullName.trim()}`).join('; ') || (file.message || 'não rodou').split('\n')[0]
    found.push({ rule: 'G3', file: relative(file.name), detail })
  }
  if (!report) result.code ||= 1
  return orToolFailure(found, result, 'G3', 'api/vitest.config.mts')
}

async function unused(project) {
  const result = await run(bin(['knip', 'bin', 'knip.js']), ['--directory', project, '--reporter', 'json', '--no-progress'])
  const report = parseJson(result)
  const found = []
  for (const file of report?.files ?? []) found.push({ rule: 'G10', file: `${project}/${file}`, detail: 'arquivo sem uso' })
  for (const { file, ...kinds } of report?.issues ?? []) {
    for (const [kind, issues] of Object.entries(kinds)) {
      if (kind === 'owners') continue
      // Lista na maioria dos tipos; objeto de listas em enumMembers.
      for (const item of Object.values(issues).flat()) {
        found.push({ rule: 'G10', file: `${project}/${file}`, line: item.line, detail: `${item.name} (${kind})` })
      }
    }
  }
  if (!report) result.code ||= 1
  return orToolFailure(found, result, 'G10', `${project}/knip.json`)
}

async function own(script) {
  const result = await run(path.join(ROOT, 'gates', script), [])
  const rule = { 'docs.mjs': 'P3', 'lockfile.mjs': 'P4' }[script] ?? 'G4'
  const found = parseJson(result)
  return found ?? orToolFailure([], { ...result, code: result.code || 1 }, rule, `gates/${script}`)
}

const CHECKS = [
  { name: 'tipos api', rules: ['G1'], run: () => types('api') },
  { name: 'tipos web', rules: ['G1'], run: () => types('web') },
  { name: 'lint', rules: ['G2'], run: lint },
  { name: 'testes unitários', rules: ['G3'], run: unitTests },
  { name: 'arquitetura', rules: ['G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'P1', 'P2'], run: () => own('arquitetura.mjs') },
  { name: 'sem uso api', rules: ['G10'], run: () => unused('api') },
  { name: 'sem uso web', rules: ['G10'], run: () => unused('web') },
  { name: 'documentação', rules: ['P3'], run: () => own('docs.mjs') },
  { name: 'lockfile', rules: ['P4'], run: () => own('lockfile.mjs') },
]

const only = process.argv.slice(2).map((id) => id.toUpperCase())
const unknown = only.filter((id) => !RULES[id])
if (unknown.length > 0) {
  console.error(`Regra desconhecida: ${unknown.join(', ')}. Existem: ${Object.keys(RULES).join(', ')}`)
  process.exit(2)
}

const missing = ['', 'api', 'web'].filter((dir) => !exists(path.join(dir, 'node_modules')))
if (missing.length > 0) {
  console.error('Dependências não instaladas. Rode "npm run up" na raiz (ou "npm ci" na raiz, em api/ e em web/).')
  process.exit(2)
}

const checks = CHECKS.filter((check) => only.length === 0 || check.rules.some((id) => only.includes(id)))
const results = await Promise.all(
  checks.map(async (check) => {
    const start = Date.now()
    let violations
    try {
      violations = await check.run()
    } catch (err) {
      violations = [{ rule: check.rules[0], file: 'gates/run.mjs', detail: `a verificação quebrou: ${err.stack}` }]
    }
    if (only.length > 0) violations = violations.filter((v) => only.includes(v.rule))
    console.log(`${violations.length === 0 ? 'ok   ' : 'FALHA'} ${check.name} (${((Date.now() - start) / 1000).toFixed(1)}s)`)
    return violations
  }),
)

const order = Object.keys(RULES)
const violations = results
  .flat()
  .sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule) || a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0))

if (violations.length === 0) {
  console.log('\nGates: nenhuma violação.')
} else {
  const broken = [...new Set(violations.map((v) => v.rule))]
  console.log('\nRegras quebradas:')
  for (const id of broken) console.log(`  ${id}: ${RULES[id]}`)
  console.log(`\nViolações (${violations.length}):`)
  for (const v of violations) console.log(`${v.rule} ${v.file}${v.line ? `:${v.line}` : ''} ${v.detail ?? ''}`.trimEnd())
}
process.exitCode = violations.length === 0 ? 0 : 1
