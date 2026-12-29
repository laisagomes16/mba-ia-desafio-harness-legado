#!/usr/bin/env bash
# Testa os gates: planta cada violação do kit-gates/ e as de gates/violacoes/ (regras próprias e outras
# formas de escrever o mesmo erro), uma de cada vez, e confere se foi barrada.
# Uso: npm run gates:kit            (todas; alguns minutos)
#      npm run gates:kit -- P1      (só uma regra)
set -u
cd "$(dirname "$0")/.." || exit 2
kit=$(mktemp -d "${TMPDIR:-/tmp}/balcao-kit.XXXXXX") || exit 2
trap 'rm -rf "$kit"' EXIT
cp kit-gates/verificar.sh "$kit/"
mkdir "$kit/violacoes"
cp -R kit-gates/violacoes/. gates/violacoes/. "$kit/violacoes/"
bash "$kit/verificar.sh" . "npm run --silent gates" "$@"
