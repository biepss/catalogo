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
sql.append(",\n".join(f"  ({q(c)}, {i + 1})" for i, c in enumerate(categorias)))
sql.append("on conflict (nome) do update set ordem = excluded.ordem;")

valores = []
for i, l in enumerate(linhas):
    esgotado = l["preco"].strip().lower() == "esgotado"
    preco = "null" if esgotado else l["preco"].replace(",", ".")
    if not esgotado:
        assert float(preco) >= 0.1, l
    valores.append(
        f"  ({q(l['categoria'])}, {q(l['nome'])}, {preco}, {q(l['unidade'])}, "
        f"{'true' if esgotado else 'false'}, {q(l['descricao'])}, {i + 1})"
    )
sql.append(
    "insert into public.itens (categoria_id, nome, preco, unidade, esgotado, descricao, ordem)\n"
    "select c.id, v.nome, v.preco, v.unidade, v.esgotado, v.descricao, v.ordem\n"
    "from (values\n" + ",\n".join(valores) + "\n) as v(categoria, nome, preco, unidade, esgotado, descricao, ordem)\n"
    "join public.categorias c on c.nome = v.categoria\n"
    "on conflict (categoria_id, nome) do update set preco = excluded.preco, unidade = excluded.unidade,\n"
    "  esgotado = excluded.esgotado, descricao = excluded.descricao, ordem = excluded.ordem;"
)
sql.append("commit;")
(raiz / "supabase/seed.sql").write_text("\n".join(sql) + "\n", encoding="utf-8")
print(f"{len(categorias)} categorias, {len(linhas)} itens")
