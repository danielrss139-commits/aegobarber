#!/bin/sh
# Monta a pasta dist/ (o que vai para o Cloudflare Pages). As funções ficam em functions/ e server/.
set -e
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
cp index.html tema-claro.css tema-navy.css favicon.ico legal.css precos.js planos.js vitrine.js planos.css planos.html termos.html privacidade.html ajuda.html _headers _redirects dist/
cp -R demo dono cadastro dist/
echo "dist/ pronto"
