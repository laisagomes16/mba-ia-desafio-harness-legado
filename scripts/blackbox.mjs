// Roda a suíte caixa-preta contra a API desta cópia. Argumentos extras vão para o Vitest.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { ROOT, fail, isRunning, readState, run, settings } from './lib/copia.mjs'

const state = readState()
if (!state || !isRunning('api', state) || !isRunning('worker', state)) fail('esta cópia não está no ar. Rode "npm run up" antes.')

const cwd = path.join(ROOT, 'blackbox')
if (!existsSync(path.join(cwd, 'node_modules'))) run('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd, quiet: true })
run('npm', ['test', '--', ...process.argv.slice(2)], { cwd, env: { API_URL: settings(state).apiUrl } })
