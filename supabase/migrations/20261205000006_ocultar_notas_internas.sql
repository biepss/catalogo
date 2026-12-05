-- As notas de preço (palpite, justificativa, dúvida, notas por reino e contexto político dos reinos)
-- são só para uso interno: a API pública deixa de enxergar essas colunas.
revoke select on public.itens, public.reinos, public.precos_regionais from anon, authenticated;

grant select (id, categoria_id, nome, preco, unidade, esgotado, descricao, ordem, criado_em, atualizado_em,
              tags, peso_kg, fonte, ataque, propriedades)
  on public.itens to anon, authenticated;
grant select (id, nome, ordem) on public.reinos to anon, authenticated;
grant select (item_id, reino_id, status, preco, atualizado_em) on public.precos_regionais to anon, authenticated;
