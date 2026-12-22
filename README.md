# Catálogo de La Magie

Site de consulta dos preços do cenário de RPG **La Magie** (moeda T$, Tibar).
Os dados ficam no projeto Supabase **Catalogo**.

## Como funciona

- Site estático: `index.html`, `styles.css`, `app.js` e `config.js`. Não tem build.
- O navegador lê as tabelas `categorias` e `itens` direto da API do Supabase com a chave publicável.
- O banco só aceita leitura pública (RLS + `grant select`). Ninguém consegue alterar preços pelo site.

## Ficha do item

A lista fica à esquerda e a ficha do item selecionado à direita (no celular, a ficha abre em tela cheia).
A ficha usa as colunas opcionais de `itens`: `descricao`, `tags`, `peso_kg`, `fonte`, `ataque` e `propriedades`.
Só aparece o que estiver preenchido. Em `dados/catalogo.tsv`, `\n` separa as linhas de `ataque` e `propriedades`,
e em `propriedades` o texto antes de `: ` vira rótulo em negrito.

## Reinos

O site tem uma aba por reino (Astapor e Valkarya). A tabela `precos_regionais` guarda só o que muda em cada reino
(`status` = `disponivel`, `esgotado` ou `sem_cotacao`, preço e se o preço é `palpite`); o resto usa o preço geral de `itens`.
Os dados ficam em `dados/precos_regionais.tsv` e entram no mesmo `seed.sql`.

## Busca

- Tolera erros de digitação (ex.: `espda longa`), mas só mostra resultados aproximados quando não há nenhum exato.
- Entende filtros de preço e estado no meio do texto: `<50`, `>100`, `10-60`, `até 5`, `acima de 500`, `esgotado`, `disponível`.
- Sugestões enquanto digita (setas + Enter), e `/` foca a busca.

## Regras de dados

- `preco` em T$, com mínimo de T$ 0,1.
- **Esgotado é um status, não um preço**: item esgotado tem `esgotado = true` e `preco` nulo. O banco recusa qualquer outra combinação.
- Preço regional fica na `descricao`, nunca como segundo preço.
- `unidade` é opcional (ex.: Corda, por metro).

## Editar preços

Edite `dados/catalogo.tsv` ou `dados/precos_regionais.tsv` (separados por tabulação; use `Esgotado` na coluna de preço
quando for o caso) e faça commit na `master`. A Action **Atualizar banco (Supabase)** roda sozinha: aplica as migrations
novas de `supabase/migrations/` e roda o seed, que é idempotente (pode rodar quantas vezes quiser).

Ela precisa do segredo `SUPABASE_DB_URL` no repositório (Settings → Secrets and variables → Actions), com a connection
string do **Session pooler** do projeto Catalogo e a senha do banco no lugar de `[YOUR-PASSWORD]`.

## Rodar localmente

```sh
python3 -m http.server 8000
```

Depois abra http://localhost:8000.

## Publicar

Qualquer hospedagem estática serve. Com GitHub Pages: Settings → Pages → Deploy from a branch → `master` / raiz.
