#!/usr/bin/env bash
# Aplica, em ordem, os arquivos de supabase/migrations que ainda não foram aplicados.
# O controle fica na tabela importacao.migracoes_aplicadas (fora da API pública).
set -euo pipefail
: "${SUPABASE_DB_URL:?defina SUPABASE_DB_URL}"
psql_() { psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q "$@"; }

psql_ -c "create schema if not exists importacao;
          create table if not exists importacao.migracoes_aplicadas (
            arquivo text primary key, aplicada_em timestamptz not null default now());"

for arquivo in $(ls supabase/migrations/*.sql | sort); do
  nome=$(basename "$arquivo")
  ja=$(psql "$SUPABASE_DB_URL" -tA -c "select 1 from importacao.migracoes_aplicadas where arquivo = '$nome'")
  if [ "$ja" = "1" ]; then
    echo "já aplicada: $nome"
    continue
  fi
  echo "aplicando: $nome"
  { echo "begin;"; cat "$arquivo"; echo; echo "insert into importacao.migracoes_aplicadas (arquivo) values ('$nome');"; echo "commit;"; } | psql_
done
