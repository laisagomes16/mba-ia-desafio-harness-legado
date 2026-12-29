// Regra P3: a documentação para agentes não mente. Imprime as violações em JSON.
// Em AGENTS.md, CLAUDE.md, README.md e docs/*.md, todo `npm run x` e todo `caminho/` entre crases precisa existir.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { ROOT, exists, walk } from './lib.mjs'

const MAX_LINES = 60
const violations = []
const report = (file, line, detail) => violations.push({ rule: 'P3', file, line, detail })
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8')
const scripts = (dir) => JSON.parse(read(path.join(dir, 'package.json'))).scripts ?? {}

// Fora do Git: o que a subida cria e o arquivo opcional que troca o modo da IA.
const UNVERSIONED = /^(\.balcao(\/|$)|api\/\.env$)/
// Destinos dos exemplos de violação, que só existem enquanto alguém os planta.
const PLANTED = new Set(walk('gates/violacoes').map((file) => file.replace(/^.*?\/arquivos\//, '').replace(/\.modelo$/, '')))

function check(file, line, code) {
  const command = code.match(/^(?:cd (\S+) && )?npm (?:run |(?=test\b))(?:-s )?([\w:-]+)/)
  if (command) {
    const dir = command[1]?.startsWith('..') ? '.' : (command[1] ?? '.')
    if (!exists(path.join(dir, 'package.json'))) report(file, line, `pasta "${dir}" sem package.json em "${code}"`)
    else if (!scripts(dir)[command[2]]) report(file, line, `comando "${code}" não existe em ${path.join(dir, 'package.json')}`)
    return
  }
  // Os argumentos de outros comandos (bash x.sh, git apply y) também podem ser caminhos.
  for (const word of code.split(/\s+/)) {
    const looksLikePath = /^[\w.@-]+(\/[\w.@*-]*)+$/.test(word) || /^[\w-]+\.(md|mjs|json|sh|ts|yml)$/.test(word)
    if (!looksLikePath || /^(@|\.\.)/.test(word) || UNVERSIONED.test(word) || PLANTED.has(word)) continue
    if (!exists(word.replace(/\/?\*.*$/, ''))) report(file, line, `caminho "${word}" não existe`)
  }
}

for (const file of ['AGENTS.md', 'CLAUDE.md', 'README.md', ...walk('docs').filter((f) => f.endsWith('.md'))]) {
  if (!exists(file)) {
    report(file, undefined, 'arquivo obrigatório não existe')
    continue
  }
  let fenced = false
  read(file).split('\n').forEach((text, i) => {
    if (text.startsWith('```')) fenced = !fenced
    else if (fenced) check(file, i + 1, text.replace(/\s+#.*$/, '').trim())
    else for (const [, code] of text.matchAll(/`([^`]+)`/g)) check(file, i + 1, code)
  })
}

if (exists('AGENTS.md')) {
  const lines = read('AGENTS.md').trimEnd().split('\n').length
  if (lines > MAX_LINES) report('AGENTS.md', undefined, `${lines} linhas; o máximo é ${MAX_LINES}`)
}
if (exists('CLAUDE.md') && !read('CLAUDE.md').includes('AGENTS.md')) report('CLAUDE.md', undefined, 'não aponta para o AGENTS.md')

console.log(JSON.stringify(violations))
