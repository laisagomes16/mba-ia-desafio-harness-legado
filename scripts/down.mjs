// Derruba tudo que o "npm run up" desta cópia iniciou, e só desta cópia.
// Os dados ficam para a próxima subida. Com --dados, apaga também o banco e os anexos.
import { rmSync } from 'node:fs'
import { ID, STATE_DIR, compose, fail, readState, stopAll } from './lib/copia.mjs'

const args = process.argv.slice(2)
const wipe = args.includes('--dados')
const unknown = args.filter((arg) => arg !== '--dados')
if (unknown.length > 0) fail(`opção desconhecida: ${unknown.join(' ')}. Só existe --dados.`)

const state = readState()
if (state) await stopAll(state)
compose(wipe ? ['down', '--volumes'] : ['down'], state?.ports)
if (wipe) rmSync(`${STATE_DIR}/uploads`, { recursive: true, force: true })

console.log(`Balcão derrubado (${ID}). ${wipe ? 'Banco e anexos apagados.' : 'Banco e anexos mantidos.'}`)
