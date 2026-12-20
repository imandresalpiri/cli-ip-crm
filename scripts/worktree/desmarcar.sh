#!/usr/bin/env bash
# Corre el comando que le pasan y, sólo si sale bien, quita la marca de base usada que dejó `pnpm test:e2e` (la lee
# scripts/flujo/verificar.sh). Lo usa `pnpm db:reset`, detrás de solo-carril.sh y de candado.sh (package.json).
#
#   bash scripts/worktree/desmarcar.sh <comando…>
set -euo pipefail
"$@"
rm -f "$(git rev-parse --git-path base-usada)"
