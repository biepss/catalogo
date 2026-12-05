-- Campos da ficha do item. Todos opcionais: a ficha só mostra o que estiver preenchido.
alter table public.itens
  add column tags text[] not null default '{}',
  add column peso_kg numeric(10, 2) check (peso_kg is null or peso_kg >= 0),
  add column fonte text,
  add column ataque text,
  add column propriedades text;
