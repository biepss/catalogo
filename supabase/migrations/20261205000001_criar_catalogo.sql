-- Catálogo de preços de La Magie (moeda T$).
-- "Esgotado" é um status, não um preço: item esgotado tem preco nulo.

create table public.categorias (
  id smallint generated always as identity primary key,
  nome text not null unique,
  ordem smallint not null
);

create table public.itens (
  id bigint generated always as identity primary key,
  categoria_id smallint not null references public.categorias(id),
  nome text not null,
  preco numeric(12, 1),
  unidade text,
  esgotado boolean not null default false,
  descricao text,
  ordem integer not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint itens_nome_unico unique (categoria_id, nome),
  constraint itens_preco_minimo check (preco is null or preco >= 0.1),
  constraint itens_preco_ou_esgotado check (esgotado = (preco is null))
);

create index itens_categoria_idx on public.itens (categoria_id, ordem);

create or replace function public.tocar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger itens_atualizado_em
before update on public.itens
for each row execute function public.tocar_atualizado_em();

-- Leitura pública; sem políticas de escrita (só o painel do Supabase edita por enquanto).
alter table public.categorias enable row level security;
alter table public.itens enable row level security;

create policy "categorias leitura publica" on public.categorias
  for select to anon, authenticated using (true);

create policy "itens leitura publica" on public.itens
  for select to anon, authenticated using (true);
