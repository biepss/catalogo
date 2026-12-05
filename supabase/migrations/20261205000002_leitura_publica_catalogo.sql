-- O papel anon precisa do GRANT além da política de RLS para conseguir ler.
grant select on public.categorias, public.itens to anon, authenticated;
