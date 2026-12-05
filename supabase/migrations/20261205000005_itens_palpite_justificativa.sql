-- Marca de palpite no preço geral, justificativa do preço e dúvida em aberto.
alter table public.itens
  add column palpite boolean not null default false,
  add column justificativa text,
  add column duvida text;

-- Ordem das categorias como número inteiro com espaço para inserir novas.
alter table public.categorias alter column ordem type integer;
