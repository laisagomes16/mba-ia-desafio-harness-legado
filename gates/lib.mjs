import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function exists(file) {
  return existsSync(path.join(ROOT, file))
}

/** Caminho a partir da raiz, sempre com "/". */
export function relative(file) {
  return path.relative(ROOT, file).split(path.sep).join('/')
}

/** Arquivos de uma pasta, sem node_modules nem o dist gerado na raiz de cada projeto. */
export function walk(dir) {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`
    if (entry.name === 'node_modules' || file === 'api/dist' || file === 'web/dist') return []
    return entry.isDirectory() ? walk(file) : [file]
  })
}
