"""Gera supabase/seed.sql a partir de dados/catalogo.tsv.

Uso: python3 scripts/gerar_seed.py
"""
import csv
from pathlib import Path

raiz = Path(__file__).resolve().parent.parent
linhas = list(csv.DictReader((raiz / "dados/catalogo.tsv").open(encoding="utf-8"), delimiter="\t"))


def q(texto):
    return "null" if not texto else "'" + texto.replace("'", "''") + "'"


categorias = list(dict.fromkeys(l["categoria"] for l in linhas))
sql = ["-- Gerado por scripts/gerar_seed.py. Edite dados/catalogo.tsv e rode o script de novo.", "begin;"]
sql.append("insert into public.categorias (nome, ordem) values")
sql.append(",\n".join(f"  ({q(c)}, {(i + 1) * 10})" for i, c in enumerate(categorias)))
sql.append("on conflict (nome) do update set ordem = excluded.ordem;")

valores = []
for i, l in enumerate(linhas):
    esgotado = l["preco"].strip().lower() == "esgotado"
    preco = "null" if esgotado else l["preco"].replace(",", ".")
    if not esgotado:
        assert float(preco) >= 0.1, l
    texto = lambda c: q(l.get(c, "").replace("\\n", "\n"))
    tags = [t.strip() for t in l.get("tags", "").split(",") if t.strip()]
    tags_sql = "array[" + ", ".join(q(t) for t in tags) + "]::text[]" if tags else "'{}'::text[]"
    peso = l.get("peso_kg", "").replace(",", ".") or "null"
    valores.append(
        f"  ({q(l['categoria'])}, {q(l['nome'])}, {preco}, {q(l['unidade'])}, "
        f"{'true' if esgotado else 'false'}, {texto('descricao')}, {i + 1}, {tags_sql}, {peso}, "
        f"{texto('fonte')}, {'true' if l.get('palpite') == 'sim' else 'false'}, {texto('justificativa')}, {texto('duvida')}, "
        f"{texto('ataque')}, {texto('propriedades')})"
    )
sql.append(
    "insert into public.itens (categoria_id, nome, preco, unidade, esgotado, descricao, ordem, tags, peso_kg, fonte, palpite, justificativa, duvida, ataque, propriedades)\n"
    "select c.id, v.nome, v.preco::numeric, v.unidade, v.esgotado, v.descricao, v.ordem, v.tags, v.peso_kg::numeric, v.fonte, v.palpite, v.justificativa, v.duvida, v.ataque, v.propriedades\n"
    "from (values\n" + ",\n".join(valores) + "\n) as v(categoria, nome, preco, unidade, esgotado, descricao, ordem, tags, peso_kg, fonte, palpite, justificativa, duvida, ataque, propriedades)\n"
    "join public.categorias c on c.nome = v.categoria\n"
    "on conflict (categoria_id, nome) do update set preco = excluded.preco, unidade = excluded.unidade,\n"
    "  esgotado = excluded.esgotado, descricao = excluded.descricao, ordem = excluded.ordem, tags = excluded.tags,\n"
    "  peso_kg = excluded.peso_kg, fonte = excluded.fonte, palpite = excluded.palpite,\n"
    "  justificativa = excluded.justificativa, duvida = excluded.duvida,\n"
    "  ataque = excluded.ataque, propriedades = excluded.propriedades;"
)

REINOS = [
    ("Astapor", "Sequestros e sacrifícios de bruxas atingem pessoas e gado: derivados de gado, mão de obra e transporte por terra estão mais caros. "
     "Metal civil está escasso, mas as armas são subsidiadas pelo governo. Munições de dirigíveis, cápsulas, raios de energia e barcos estão bloqueados para venda até a demanda do governo ser suprida."),
    ("Valkarya", "A rainha bancou o abastecimento do próprio bolso: os preços se mantêm, não há escassez de metal civil (nem subsídio às armas, que custam o preço de mercado) e nada esgotou por falta de abastecimento (só faltam os itens sem exportador, que também faltam em Astapor). "
     "Ainda assim, é questão de tempo."),
]
sql.append("insert into public.reinos (nome, ordem, descricao) values")
sql.append(",\n".join(f"  ({q(n)}, {i + 1}, {q(d)})" for i, (n, d) in enumerate(REINOS)))
sql.append("on conflict (nome) do update set ordem = excluded.ordem, descricao = excluded.descricao;")

regionais = list(csv.DictReader((raiz / "dados/precos_regionais.tsv").open(encoding="utf-8"), delimiter="\t"))
nomes = {(l["categoria"], l["nome"]) for l in linhas}
vals = []
for r in regionais:
    assert (r["categoria"], r["nome"]) in nomes, r
    preco = r["preco"].replace(",", ".") or "null"
    vals.append(f"  ({q(r['reino'])}, {q(r['categoria'])}, {q(r['nome'])}, {q(r['status'])}, {preco}, "
                f"{'true' if r['palpite'] == 'sim' else 'false'}, {q(r['nota'])})")
sql.append("delete from public.precos_regionais;")
sql.append(
    "insert into public.precos_regionais (item_id, reino_id, status, preco, palpite, nota)\n"
    "select i.id, r.id, v.status, v.preco::numeric, v.palpite, v.nota\n"
    "from (values\n" + ",\n".join(vals) + "\n) as v(reino, categoria, nome, status, preco, palpite, nota)\n"
    "join public.reinos r on r.nome = v.reino\n"
    "join public.categorias c on c.nome = v.categoria\n"
    "join public.itens i on i.categoria_id = c.id and i.nome = v.nome\n"
    "on conflict (item_id, reino_id) do update set status = excluded.status, preco = excluded.preco,\n"
    "  palpite = excluded.palpite, nota = excluded.nota;"
)
sql.append("commit;")
(raiz / "supabase/seed.sql").write_text("\n".join(sql) + "\n", encoding="utf-8")
print(f"{len(categorias)} categorias, {len(linhas)} itens, {len(regionais)} preços regionais")
