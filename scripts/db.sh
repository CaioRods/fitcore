#!/usr/bin/env bash
#
# Postgres local descartável para desenvolver e testar as migrations sem
# Supabase CLI e sem Docker. O cluster vive em .db/ (ignorado pelo git) e não
# encosta em nenhum outro Postgres da máquina.
#
#   ./scripts/db.sh up      sobe o cluster
#   ./scripts/db.sh reset   recria o banco e aplica todas as migrations
#   ./scripts/db.sh test    roda os testes de RLS e isolamento
#   ./scripts/db.sh shell   abre um psql
#   ./scripts/db.sh down    derruba o cluster
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGDATA="$ROOT/.db/data"
PORT="${FITCORE_PG_PORT:-55433}"

# O socket unix do Postgres tem limite de 103 bytes no caminho — por isso ele
# fica em .db/ e não dentro de data/.
export PGHOST="$ROOT/.db"
export PGPORT="$PORT"
export PGUSER=postgres
export PGCLIENTENCODING=UTF8
# initdb recusa rodar com locale que force multithread no postmaster no macOS.
export LC_ALL=C LANG=C

need() { command -v "$1" >/dev/null || { echo "faltando: $1 (brew install postgresql@16)"; exit 1; }; }

running() { pg_ctl -D "$PGDATA" status >/dev/null 2>&1; }

cmd_up() {
  need initdb; need pg_ctl; need psql
  if [ ! -d "$PGDATA" ]; then
    echo "criando cluster em .db/data"
    mkdir -p "$PGDATA"
    initdb -D "$PGDATA" -U postgres --auth=trust >/dev/null
  fi
  if running; then echo "já está no ar (porta $PORT)"; return; fi
  pg_ctl -D "$PGDATA" -o "-p $PORT -k $PGHOST" -l "$ROOT/.db/server.log" start >/dev/null
  echo "no ar: porta $PORT, socket $PGHOST"
}

cmd_down() {
  running && pg_ctl -D "$PGDATA" stop -m fast >/dev/null && echo "parado" || echo "não estava rodando"
}

cmd_reset() {
  cmd_up
  psql -d postgres -q -c "drop database if exists fitcore with (force)" </dev/null
  psql -d postgres -q -c "create database fitcore" </dev/null
  for f in "$ROOT"/supabase/migrations/*.sql; do
    printf '  %s\n' "$(basename "$f")"
    psql -d fitcore -v ON_ERROR_STOP=1 -q -f "$f" </dev/null
  done
  echo "schema aplicado"
}

cmd_test() {
  cmd_up
  for f in "$ROOT"/supabase/tests/*.sql; do
    echo "== $(basename "$f")"
    psql -d fitcore -v ON_ERROR_STOP=1 -f "$f" </dev/null 2>&1 | grep -E "NOTA:|ERRO:|FALHOU" || true
  done
}

cmd_shell() { cmd_up; psql -d fitcore; }

case "${1:-}" in
  up) cmd_up ;;
  down) cmd_down ;;
  reset) cmd_reset ;;
  test) cmd_test ;;
  shell) cmd_shell ;;
  *) sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' ; exit 1 ;;
esac
