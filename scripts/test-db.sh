#!/usr/bin/env bash
# Runs the database integration suite against a REAL PostgreSQL server.
# - If DATABASE_URL is set, it is used as-is (must be a disposable test database
#   with the Supabase shim or a local Supabase stack — never production).
# - Otherwise a throwaway local cluster is created with initdb (PostgreSQL 15+).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ -z "${DATABASE_URL:-}" ]]; then
  PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
  if [[ -z "$PGBIN" || ! -x "$PGBIN/initdb" ]]; then
    PGBIN="$(dirname "$(command -v initdb || true)")"
  fi
  [[ -x "$PGBIN/initdb" ]] || { echo "initdb not found; set PGBIN or DATABASE_URL" >&2; exit 1; }
  DATA="$(mktemp -d /tmp/rms-pg-XXXXXX)"
  PORT="${PGPORT_TEST:-54329}"
  RUN_AS=()
  if [[ "$(id -u)" == "0" ]]; then
    id rmspg >/dev/null 2>&1 || useradd -M -s /usr/sbin/nologin rmspg
    chown -R rmspg "$DATA"; RUN_AS=(runuser -u rmspg --)
  fi
  "${RUN_AS[@]}" "$PGBIN/initdb" -D "$DATA" -U postgres -A trust --no-sync >/dev/null
  "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k $DATA -c max_connections=200 -c fsync=off" -l "$DATA/log" -w start >/dev/null
  trap '"${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATA"' EXIT
  export DATABASE_URL="postgresql://postgres@127.0.0.1:$PORT/postgres"
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -c "create database rms_test" >/dev/null
  export DATABASE_URL="postgresql://postgres@127.0.0.1:$PORT/rms_test"
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f supabase/test-shim/00_supabase_auth_shim.sql >/dev/null
fi

for f in supabase/migrations/*.sql; do
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null
done
echo "Migrations applied to $(psql "$DATABASE_URL" -Atc 'select version()' | cut -d' ' -f1-2)"

if [[ "${1:-}" == "--types" ]]; then
  node scripts/gen-db-types.mjs; exit 0
fi
if [[ "${1:-}" == "--bench" ]]; then
  node scripts/bench-db.mjs; exit 0
fi
npx vitest run --project db "$@"
