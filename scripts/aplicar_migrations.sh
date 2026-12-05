#!/usr/bin/env bash
# Aplica, em ordem, os arquivos de supabase/migrations que ainda não foram aplicados.
# O controle fica na tabela importacao.migracoes_aplicadas (fora da API pública).
set -euo pipefail
: "${SUPABASE_DB_URL:?defina SUPABASE_DB_URL}"
psql_() { psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q "$@"; }

psql_ -c "create schema if not exists importacao;
          create table if not exists importacao.migracoes_aplicadas (
            arquivo text primary key, aplicada_em timestamptz not null default now());"

# As migrations até 20261205000005 foram aplicadas à mão antes desta Action existir.
# Se o banco já tem o catálogo e o controle está vazio, registra essas como aplicadas.
psql_ -c "insert into importacao.migracoes_aplicadas (arquivo)
          select a from unnest(array[
            '20261205000001_criar_catalogo.sql', '20261205000002_leitura_publica_catalogo.sql',
            '20261205000003_reinos_precos_regionais.sql', '20261205000004_detalhes_dos_itens.sql',
            '20261205000005_itens_palpite_justificativa.sql']) a
          where to_regclass('public.itens') is not null
            and not exists (select 1 from importacao.migracoes_aplicadas)
          on conflict do nothing;"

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
