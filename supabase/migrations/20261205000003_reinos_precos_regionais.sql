-- Reinos e preços por reino. Um item sem linha em precos_regionais usa o preço geral do catálogo.

create table public.reinos (
  id smallint generated always as identity primary key,
  nome text not null unique,
  ordem smallint not null,
  descricao text
);

create table public.precos_regionais (
  item_id bigint not null references public.itens(id) on delete cascade,
  reino_id smallint not null references public.reinos(id) on delete cascade,
  status text not null default 'disponivel' check (status in ('disponivel', 'esgotado', 'sem_cotacao')),
  preco numeric(12, 1),
  palpite boolean not null default false,
  nota text,
  atualizado_em timestamptz not null default now(),
  primary key (item_id, reino_id),
  constraint precos_regionais_minimo check (preco is null or preco >= 0.1),
  constraint precos_regionais_preco_status check ((status = 'disponivel') = (preco is not null))
);

create index precos_regionais_reino_idx on public.precos_regionais (reino_id);

create trigger precos_regionais_atualizado_em
before update on public.precos_regionais
for each row execute function public.tocar_atualizado_em();

alter table public.reinos enable row level security;
alter table public.precos_regionais enable row level security;

create policy "reinos leitura publica" on public.reinos
  for select to anon, authenticated using (true);
create policy "precos regionais leitura publica" on public.precos_regionais
  for select to anon, authenticated using (true);

grant select on public.reinos, public.precos_regionais to anon, authenticated;
