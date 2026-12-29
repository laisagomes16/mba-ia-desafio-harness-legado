// Regras G4 a G9, P1 e P2, lidas da árvore sintática do TypeScript, e a parte da G10 que o Knip não vê
// (arquivo que não é código e dependência opcional ou peer). Imprime as violações em JSON.
//
// Por que não uma ferramenta pronta: import só de tipo, import('x').Tipo, require, export ... from,
// jest/vi.mock e process['env'] são formas do mesmo acoplamento, e aqui todas passam pelo mesmo caminho.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { ROOT, exists, relative, walk } from './lib.mjs'

const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/
const violations = []

function report(rule, file, node, detail) {
  const line = node ? node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1 : undefined
  if (violations.some((v) => v.rule === rule && v.file === file && v.line === line && (line || v.detail === detail))) return
  violations.push({ rule, file, line, detail })
}

function compilerOptions(project) {
  const file = path.join(ROOT, project, 'tsconfig.json')
  const { config, error } = ts.readConfigFile(file, ts.sys.readFile)
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'))
  return ts.parseJsonConfigFileContent(config, ts.sys, path.join(ROOT, project)).options
}
const options = { api: compilerOptions('api'), web: compilerOptions('web') }

function literalText(node) {
  if (!node) return undefined
  if (ts.isStringLiteralLike(node)) return node.text
  if (ts.isLiteralTypeNode(node)) return literalText(node.literal)
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return literalText(node.expression)
  return undefined
}

const isImportMeta = (node) => ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword

/** Todo texto que nomeia outro módulo, seja qual for a sintaxe. */
function moduleReferences(source) {
  const found = []
  const loaders = new Set() // const carrega = createRequire(...)
  const add = (node, literal) => {
    const text = literalText(literal)
    if (text !== undefined) found.push({ node, text })
  }
  for (const ref of [...source.referencedFiles, ...source.typeReferenceDirectives]) {
    found.push({ node: source.endOfFileToken, text: ref.fileName })
  }
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node, node.moduleSpecifier)
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) add(node, node.moduleReference.expression)
    else if (ts.isImportTypeNode(node)) add(node, node.argument)
    else if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) add(node, node.name)
    else if (ts.isVariableDeclaration(node) && /^(\w+\.)?createRequire\(/.test(node.initializer?.getText() ?? '')) loaders.add(node.name.getText())
    else if (ts.isCallExpression(node)) {
      const callee = node.expression
      const text = callee.getText()
      const loads =
        callee.kind === ts.SyntaxKind.ImportKeyword ||
        /^(module\.)?require(\.resolve)?$/.test(text) ||
        /^vi\.(mock|doMock|importActual|importMock)$/.test(text) ||
        text === 'import.meta.resolve' ||
        loaders.has(text.replace(/\.resolve$/, '')) ||
        /^(\w+\.)?createRequire\(.*\)$/s.test(text)
      if (loads) add(node, node.arguments[0])
      if (text.startsWith('import.meta.glob')) {
        const patterns = node.arguments[0]
        for (const p of patterns && ts.isArrayLiteralExpression(patterns) ? patterns.elements : [patterns]) add(node, p)
      }
    } else if (ts.isNewExpression(node) && node.expression.getText() === 'URL' && node.arguments?.[1]?.getText() === 'import.meta.url') {
      add(node, node.arguments[0])
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/** Para onde o import aponta: um arquivo do repositório ou um pacote. */
function resolve(text, file) {
  const from = path.join(ROOT, file)
  const clean = text.replace(/[?#].*$/, '')
  const { resolvedModule } = ts.resolveModuleName(clean, from, options[file.split('/')[0]], ts.sys)
  const target = resolvedModule && relative(resolvedModule.resolvedFileName)
  if (target && !target.startsWith('..') && !target.includes('node_modules/')) return { target }
  if (/^\.{0,2}\//.test(clean) || clean === '.' || clean === '..') {
    // Não resolveu (arquivo que ainda não existe, padrão de glob): vale o caminho escrito.
    return { target: relative(path.resolve(path.dirname(from), clean)) }
  }
  return { pkg: clean.replace(/^node:/, '') }
}

const isPackage = (pkg, name) => pkg === name || pkg?.startsWith(`${name}/`)
const isPrisma = (pkg) => isPackage(pkg, '@prisma/client') || isPackage(pkg, '.prisma/client')
const isWeb = (pkg) => ['express', 'express-serve-static-core', 'multer'].some((name) => isPackage(pkg, name))
const isInside = (target, dir) => target === dir || target?.startsWith(`${dir}/`)
const apiPackage = JSON.parse(readFileSync(path.join(ROOT, 'api/package.json'), 'utf8')).name

function checkImport(file, { node, text }, { target, pkg }) {
  const from = (dir) => file.startsWith(`${dir}/`)
  const detail = `importa ${text}`
  if (from('api/src/http') && (isPrisma(pkg) || isInside(target, 'api/src/repositories'))) report('G4', file, node, detail)
  if (from('api/src/services') && (isWeb(pkg) || isInside(target, 'api/src/http'))) {
    report('G6', file, node, detail)
  }
  if (isPackage(pkg, 'openai') && !from('api/src/integrations')) report('G7', file, node, detail)
  if (from('web') && (isInside(target, 'api') || isPackage(pkg, apiPackage))) report('G8', file, node, detail)
  if (isPrisma(pkg) && !from('api/src/repositories')) report('P2', file, node, detail)
}

/** Nome da propriedade em x.nome e x['nome']. */
function accessedName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text
  if (ts.isElementAccessExpression(node)) return literalText(node.argumentExpression)
  return undefined
}

function unwrap(node) {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node)) {
    node = node.expression
  }
  return node
}

function checkEnvironment(source, file) {
  const project = file.startsWith('api/') ? 'api' : 'web'
  if (file.startsWith(`${project}/src/config/`)) return
  const label = project === 'api' ? 'process.env' : 'import.meta.env'
  // Também conta o apelido: const p = process; p.env / import p from 'node:process'.
  const aliases = new Set(['process'])
  const isHolder = (raw) => {
    const node = unwrap(raw)
    if (project === 'web') return isImportMeta(node) || (ts.isIdentifier(node) && node.text !== 'process' && aliases.has(node.text))
    return (ts.isIdentifier(node) && aliases.has(node.text)) || accessedName(node) === 'process'
  }
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && /^(node:)?process$/.test(literalText(node.moduleSpecifier) ?? '')) {
      const { name, namedBindings } = node.importClause ?? {}
      if (name) aliases.add(name.text)
      if (namedBindings && ts.isNamespaceImport(namedBindings)) aliases.add(namedBindings.name.text)
      else if (project === 'api' && namedBindings?.elements.some((e) => (e.propertyName ?? e.name).text === 'env')) report('G5', file, node, label)
    }
    if (ts.isVariableDeclaration(node) && node.initializer && isHolder(node.initializer)) {
      if (ts.isIdentifier(node.name)) aliases.add(node.name.text)
      else if (node.name.elements.some((e) => (e.propertyName ?? e.name)?.getText().replace(/['"]/g, '') === 'env')) report('G5', file, node, label)
    }
    if (accessedName(node) === 'env' && isHolder(node.expression)) report('G5', file, node, label)
    ts.forEachChild(node, visit)
  }
  visit(source)
}

/** Express.Request e Express.Multer.File são globais: acoplam o serviço ao Express sem nenhum import. */
function checkExpressGlobal(source, file) {
  const visit = (node) => {
    if (ts.isQualifiedName(node) && node.left.getText() === 'Express') report('G6', file, node, `usa o tipo global ${node.getText()}`)
    ts.forEachChild(node, visit)
  }
  visit(source)
}

const FIXED_HOST = /(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):\d+/
const FIXED_FOLDER = /^(?:file:\/\/)?\/(?:var\/)?tmp(?:\/|$)/
function checkAddresses(source, file) {
  const visit = (node) => {
    const text = ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) ? node.text : undefined
    if (text !== undefined && (FIXED_HOST.test(text) || FIXED_FOLDER.test(text))) report('P1', file, node, `endereço fixo "${text}"`)
    if (ts.isCallExpression(node) && accessedName(node.expression) === 'listen' && node.arguments[0] && ts.isNumericLiteral(node.arguments[0])) {
      report('P1', file, node, `porta fixa ${node.arguments[0].text}`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
}

/** Componentes fortemente conexos (Tarjan): cada um com mais de um arquivo é um ciclo. */
function cycles(graph) {
  const index = new Map()
  const low = new Map()
  const stack = []
  const found = []
  const connect = (file) => {
    index.set(file, index.size)
    low.set(file, index.get(file))
    stack.push(file)
    for (const next of graph.get(file)) {
      if (!graph.has(next)) continue
      if (!index.has(next)) {
        connect(next)
        low.set(file, Math.min(low.get(file), low.get(next)))
      } else if (stack.includes(next)) low.set(file, Math.min(low.get(file), index.get(next)))
    }
    if (low.get(file) !== index.get(file)) return
    const group = stack.splice(stack.indexOf(file))
    if (group.length > 1 || graph.get(file).has(file)) found.push(group.sort())
  }
  for (const file of graph.keys()) if (!index.has(file)) connect(file)
  return found
}

const graph = new Map()
const usedFiles = new Set()
const usedPackages = { api: new Set(), web: new Set() }
for (const file of [...walk('api'), ...walk('web')].filter((f) => CODE.test(f))) {
  const source = ts.createSourceFile(file, readFileSync(path.join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true)
  const inSrc = /^(api|web)\/src\//.test(file)
  const edges = new Set()
  for (const reference of moduleReferences(source)) {
    const resolved = resolve(reference.text, file)
    if (resolved.target) edges.add(resolved.target)
    if (resolved.target) usedFiles.add(resolved.target)
    else usedPackages[file.split('/')[0]].add(resolved.pkg)
    // Seed e testes de integração ficam fora de src/ e podem falar direto com o banco.
    if (inSrc || file.startsWith('web/')) checkImport(file, reference, resolved)
  }
  if (!inSrc) continue
  graph.set(file, edges)
  checkEnvironment(source, file)
  checkAddresses(source, file)
  if (file.startsWith('api/src/services/')) checkExpressGlobal(source, file)
}

for (const group of cycles(graph)) {
  for (const file of group) report('G9', file, undefined, `ciclo: ${group.join(' <-> ')}`)
}

// CSS, JSON, imagem: em uso se algum código importa ou se outro arquivo desses (ou o index.html) cita o nome.
const assets = [...walk('api/src'), ...walk('web/src')].filter((f) => !CODE.test(f))
const texts = [...assets, 'web/index.html'].map((f) => ({ file: f, text: readFileSync(path.join(ROOT, f), 'utf8') }))
for (const file of assets) {
  const cited = texts.some((other) => other.file !== file && other.text.includes(path.posix.basename(file)))
  if (!usedFiles.has(file) && !cited) report('G10', file, undefined, 'arquivo sem uso')
}
for (const project of ['api', 'web']) {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, project, 'package.json'), 'utf8'))
  for (const kind of ['optionalDependencies', 'peerDependencies']) {
    for (const name of Object.keys(manifest[kind] ?? {})) {
      if (![...usedPackages[project]].some((pkg) => isPackage(pkg, name))) report('G10', `${project}/package.json`, undefined, `${name} (${kind})`)
    }
  }
}

// web/ depender do pacote da API por caminho também é importar da API.
const web = JSON.parse(readFileSync(path.join(ROOT, 'web/package.json'), 'utf8'))
for (const [name, spec] of Object.entries({ ...web.dependencies, ...web.devDependencies })) {
  if (/^(file|link|portal):/.test(spec) && isInside(relative(path.resolve(ROOT, 'web', spec.replace(/^\w+:/, ''))), 'api')) {
    report('G8', 'web/package.json', undefined, `depende de ${name} (${spec})`)
  }
}

if (!exists('api/src') || !exists('web/src') || graph.size === 0) throw new Error('nenhum arquivo analisado')
console.log(JSON.stringify(violations))
