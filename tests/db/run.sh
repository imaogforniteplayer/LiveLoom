#!/usr/bin/env bash
# Applies the migrations to a throwaway database and runs the security tests.
# Uses an existing server when PGHOST is set; otherwise starts a temporary local cluster.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=liveloom_test_$$
if [ -z "${PGHOST:-}" ]; then
  BIN=$(pg_config --bindir 2>/dev/null || ls -d /usr/lib/postgresql/*/bin | tail -1)
  DIR=$(mktemp -d)
  as_pg() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
  [ "$(id -u)" = 0 ] && chown postgres "$DIR"
  as_pg "$BIN/initdb" -D "$DIR/data" -U postgres -A trust >/dev/null
  as_pg "$BIN/pg_ctl" -D "$DIR/data" -o "-k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
  trap 'as_pg "$BIN/pg_ctl" -D "$DIR/data" -m immediate stop >/dev/null; rm -rf "$DIR"' EXIT
  export PGHOST="$DIR" PGUSER=postgres
else
  trap 'psql -q -d postgres -c "drop database if exists $DB"' EXIT
fi
run() { PGOPTIONS='--client-min-messages=warning' psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
psql -X -q -d postgres -c "create database $DB"
run -f tests/db/supabase_stub.sql
for f in supabase/migrations/*.sql; do run -f "$f"; done
run -f supabase/seed.sql
run -f supabase/seed.sql
run -f tests/db/security.sql > /dev/null && echo "Database migrations, seed and security tests passed."
