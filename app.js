(function () {
  const cfg = window.CATALOGO_CONFIG;
  const estado = {
    itens: [], vista: [], visiveis: [], selecionado: null, categorias: [], reinos: [], regionais: [], reino: null, categoria: null, busca: "", ordenar: "auto",
    esconderEsgotados: false, precoMin: null, precoMax: null, sugestaoAtiva: -1,
  };

  const $ = (id) => document.getElementById(id);
  const normalizar = (t) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const formatoPreco = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  const PALAVRAS_VAZIAS = new Set(["de", "do", "da", "dos", "das", "e", "o", "a", "os", "as", "para", "com", "em", "t$"]);

  // ---------- Interpretação da busca ----------

  const num = (t) => Number(t.replace(",", "."));

  // Separa filtros de preço/estado ("<50", "10-60", "até 5", "esgotado") das palavras de texto.
  function interpretar(consulta) {
    let q = normalizar(consulta);
    const filtros = { min: null, max: null, esgotado: null };
    const N = "(\\d+(?:[.,]\\d+)?)";
    const regras = [
      [new RegExp(`${N}\\s*(?:-|a|ate)\\s*${N}`, "g"), (m) => { filtros.min = num(m[1]); filtros.max = num(m[2]); }],
      [new RegExp(`(?:<=?|ate|max(?:imo)?|abaixo de|menos de)\\s*${N}`, "g"), (m) => { filtros.max = num(m[1]); }],
      [new RegExp(`(?:>=?|min(?:imo)?|acima de|mais de|a partir de)\\s*${N}`, "g"), (m) => { filtros.min = num(m[1]); }],
      [/\besgotad\w*/g, () => { filtros.esgotado = true; }],
      [/\b(?:disponiv\w*|em estoque)/g, () => { filtros.esgotado = false; }],
    ];
    for (const [re, aplicar] of regras) {
      q = q.replace(re, (...m) => { aplicar(m); return " "; });
    }
    const termos = q.split(/[\s,;()/]+/).filter((t) => t && !PALAVRAS_VAZIAS.has(t));
    return { termos, filtros };
  }

  function distancia(a, b, limite) {
    if (Math.abs(a.length - b.length) > limite) return limite + 1;
    let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const atual = [i];
      let menor = i;
      for (let j = 1; j <= b.length; j++) {
        atual[j] = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        menor = Math.min(menor, atual[j]);
      }
      if (menor > limite) return limite + 1;
      ant = atual;
    }
    return ant[b.length];
  }

  const tolerancia = (termo) => (termo.length >= 8 ? 2 : termo.length >= 4 ? 1 : 0);

  // Pontua um termo contra uma lista de palavras. 0 = não encontrado.
  function pontuarTermo(termo, palavras, textoInteiro) {
    let melhor = 0;
    for (const p of palavras) {
      if (p === termo) return 3;
      if (p.startsWith(termo)) melhor = Math.max(melhor, 2.5);
      else if (p.includes(termo) && termo.length >= 3) melhor = Math.max(melhor, 1.8);
      else {
        const lim = tolerancia(termo);
        if (lim && (distancia(termo, p, lim) <= lim || distancia(termo, p.slice(0, termo.length), lim) <= lim)) {
          melhor = Math.max(melhor, 1);
        }
      }
    }
    if (!melhor && termo.length >= 3 && textoInteiro.includes(termo)) melhor = 1.5;
    return melhor;
  }

  // Relevância do item para os termos (0 = não bate). Nome pesa mais que categoria e descrição.
  function relevancia(item, termos) {
    let total = 0;
    let aproximado = false;
    for (const t of termos) {
      const pNome = pontuarTermo(t, item._palavrasNome, item._nome) * 2;
      const pResto = pontuarTermo(t, item._palavrasResto, item._resto);
      const p = Math.max(pNome, pResto);
      if (!p) return { pontos: 0, aproximado: false };
      if (p === 2 || p === 1) aproximado = true;
      total += p;
    }
    if (termos.length && item._nome.startsWith(termos.join(" "))) total += 3;
    return { pontos: total, aproximado };
  }

  // ---------- Filtragem e ordenação ----------

  function filtrar() {
    const { termos, filtros } = interpretar(estado.busca);
    const min = estado.precoMin ?? filtros.min;
    const max = estado.precoMax ?? filtros.max;
    const esgotado = estado.esconderEsgotados ? false : filtros.esgotado;

    let lista = [];
    for (const item of estado.vista) {
      if (estado.categoria !== null && item.categoria_id !== estado.categoria) continue;
      if (esgotado === true && !item.esgotado) continue;
      if (esgotado === false && item.preco === null) continue;
      if ((min !== null || max !== null) && item.preco === null) continue;
      if (min !== null && item.preco < min) continue;
      if (max !== null && item.preco > max) continue;
      const r = termos.length ? relevancia(item, termos) : { pontos: 1, aproximado: false };
      if (!r.pontos) continue;
      lista.push({ ...item, _pontos: r.pontos, _aproximado: r.aproximado });
    }
    // Resultados aproximados (com erro de digitação) só aparecem quando não há nenhum exato.
    if (lista.some((i) => !i._aproximado)) lista = lista.filter((i) => !i._aproximado);

    const porPreco = (dir) => (a, b) => {
      if ((a.preco === null) !== (b.preco === null)) return a.preco === null ? 1 : -1;
      return dir * ((a.preco ?? 0) - (b.preco ?? 0)) || a.nome.localeCompare(b.nome, "pt-BR");
    };
    if (estado.ordenar === "nome") lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    else if (estado.ordenar === "preco-asc") lista.sort(porPreco(1));
    else if (estado.ordenar === "preco-desc") lista.sort(porPreco(-1));
    else if (termos.length) lista.sort((a, b) => b._pontos - a._pontos || a.ordem - b.ordem);

    return { lista, termos, filtros: { min, max, esgotado } };
  }

  // ---------- Renderização ----------

  function destacar(texto, termos) {
    if (!termos.length) return escapar(texto);
    const norm = normalizar(texto);
    const marcas = new Array(texto.length).fill(false);
    for (const termo of termos) {
      if (termo.length < 2) continue;
      let i = norm.indexOf(termo);
      while (i !== -1) { for (let k = i; k < i + termo.length; k++) marcas[k] = true; i = norm.indexOf(termo, i + 1); }
    }
    let saida = "", aberto = false;
    for (let k = 0; k < texto.length; k++) {
      if (marcas[k] && !aberto) { saida += "<mark>"; aberto = true; }
      if (!marcas[k] && aberto) { saida += "</mark>"; aberto = false; }
      saida += escapar(texto[k]);
    }
    return aberto ? saida + "</mark>" : saida;
  }

  function textoSalario(preco) {
    const fracao = preco / cfg.salarioMedio;
    if (fracao < 0.1) return "";
    if (fracao < 1) return `${Math.round(fracao * 100)}% do salário médio`;
    const meses = fracao >= 10 ? Math.round(fracao) : Math.round(fracao * 10) / 10;
    return `${formatoPreco.format(meses)} ${meses === 1 ? "salário médio" : "salários médios"}`;
  }

  function precoTexto(item) {
    if (item.esgotado) return "Esgotado";
    if (item.semCotacao) return "Sem cotação";
    return `T$ ${formatoPreco.format(item.preco)}${item.unidade ? ` / ${item.unidade}` : ""}`;
  }

  const formatoPeso = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

  function linhaHtml(item, termos, mostrarCategoria) {
    const meta = [mostrarCategoria ? item.categoria : null, ...(item.tags || []).slice(0, 2)].filter(Boolean);
    let preco;
    if (item.esgotado) preco = '<span class="esg">Esgotado</span>';
    else if (item.semCotacao) preco = '<span class="esg">Sem cotação</span>';
    else preco = `${item.palpite ? '<span class="palp">palpite</span> ' : ""}${escapar(precoTexto(item))}`;
    const peso = item.peso_kg !== null && item.peso_kg !== undefined ? `<small>${formatoPeso.format(item.peso_kg)} kg</small>` : "";
    return `<div class="linha" role="option" id="linha-${item.id}" data-id="${item.id}" aria-selected="${item.id === estado.selecionado}">
      <div class="linha-nome">${destacar(item.nome, termos)}</div>
      <div class="linha-preco">${preco}${peso}</div>
      ${meta.length ? `<div class="linha-meta">${meta.map(escapar).join(" · ")}</div>` : ""}
    </div>`;
  }

  function renderAtivos(filtros) {
    const tags = [];
    if (estado.categoria !== null) tags.push(["categoria", estado.categorias.find((c) => c.id === estado.categoria)?.nome]);
    if (filtros.min !== null && filtros.max !== null) tags.push(["preco", `T$ ${formatoPreco.format(filtros.min)} a ${formatoPreco.format(filtros.max)}`]);
    else if (filtros.min !== null) tags.push(["preco", `a partir de T$ ${formatoPreco.format(filtros.min)}`]);
    else if (filtros.max !== null) tags.push(["preco", `até T$ ${formatoPreco.format(filtros.max)}`]);
    if (filtros.esgotado === true) tags.push(["estado", "só esgotados"]);
    if (filtros.esgotado === false) tags.push(["estado", "só disponíveis"]);
    $("ativos").innerHTML = tags
      .map(([tipo, texto]) => `<button type="button" class="tag-filtro" data-tipo="${tipo}" title="Remover filtro">${escapar(texto)}<span aria-hidden="true">×</span></button>`)
      .join("");
  }

  function render() {
    const { lista, termos, filtros } = filtrar();
    estado.visiveis = lista;
    renderAtivos(filtros);
    const esgotados = lista.filter((i) => i.esgotado).length;
    const partes = [`${lista.length} ${lista.length === 1 ? "item" : "itens"}`];
    if (esgotados) partes.push(`${esgotados} esgotado${esgotados > 1 ? "s" : ""}`);
    $("resumo").textContent = partes.join(" · ");

    if (!lista.length) {
      $("lista").innerHTML = '<p class="vazio">Nenhum item encontrado.</p>';
    } else if (estado.ordenar === "auto" && !termos.length && estado.categoria === null) {
      const grupos = new Map();
      for (const i of lista) { if (!grupos.has(i.categoria_id)) grupos.set(i.categoria_id, []); grupos.get(i.categoria_id).push(i); }
      $("lista").innerHTML = estado.categorias
        .filter((c) => grupos.has(c.id))
        .map((c) => `<h3 class="grupo-titulo">${escapar(c.nome)}</h3>${grupos.get(c.id).map((i) => linhaHtml(i, termos, false)).join("")}`)
        .join("");
    } else {
      $("lista").innerHTML = lista.map((i) => linhaHtml(i, termos, estado.categoria === null)).join("");
    }

    // Mantém a ficha num item visível: o selecionado, se ainda estiver na lista, ou o primeiro.
    if (!lista.some((i) => i.id === estado.selecionado)) estado.selecionado = lista[0]?.id ?? null;
    marcarSelecionado();
    renderFicha(termos);
  }

  function marcarSelecionado() {
    for (const el of $("lista").querySelectorAll(".linha")) el.setAttribute("aria-selected", String(Number(el.dataset.id) === estado.selecionado));
    if (estado.selecionado !== null) $("lista").setAttribute("aria-activedescendant", `linha-${estado.selecionado}`);
  }

  // ---------- Ficha do item ----------

  function renderFicha(termos = interpretar(estado.busca).termos) {
    const item = estado.vista.find((i) => i.id === estado.selecionado);
    if (!item) { $("ficha").innerHTML = '<p class="ficha-vazia">Escolha um item na lista para ver a ficha.</p>'; return; }

    const sub = [item.categoria, ...(item.tags || [])].join(" · ");
    const tags = [
      `<span class="tag forte">${escapar(item.categoria)}</span>`,
      ...(item.tags || []).map((t) => `<span class="tag">${escapar(t)}</span>`),
      estado.reino ? `<span class="tag reino">${escapar(estado.reino.nome)}</span>` : "",
      item.palpite ? '<span class="tag palpite" title="Preço estimado, ainda não confirmado">preço palpite</span>' : "",
      item.esgotado ? '<span class="tag esgotado">esgotado</span>' : "",
      item.duvida ? '<span class="tag palpite">a confirmar</span>' : "",
    ].join("");

    let valorPreco;
    if (item.esgotado || item.semCotacao) valorPreco = escapar(precoTexto(item));
    else {
      const sal = textoSalario(item.preco);
      valorPreco = `${escapar(precoTexto(item))}${sal ? `<small>${sal}</small>` : ""}`;
    }
    const caixas = [
      ["Preço", valorPreco],
      item.precoGeral !== null && item.precoGeral !== item.preco ? ["Preço geral", `<span class="riscado">T$ ${formatoPreco.format(item.precoGeral)}</span><small>fora de ${escapar(estado.reino?.nome || "")}</small>`] : null,
      ["Peso", item.peso_kg !== null && item.peso_kg !== undefined ? `${formatoPeso.format(item.peso_kg)} kg` : "—"],
      item.fonte ? ["Fonte", escapar(item.fonte)] : null,
    ].filter(Boolean).map(([r, v]) => `<div class="caixa"><div class="r">${r}</div><div class="v">${v}</div></div>`).join("");

    const paragrafos = (t) => t.split(/\n+/).map((p) => `<p>${destacar(p, termos)}</p>`).join("");
    const secoes = [];
    if (item.notaReino) secoes.push(`<section class="secao"><h3>Em ${escapar(estado.reino.nome)}</h3><p class="nota-reino">${destacar(item.notaReino, termos)}</p></section>`);
    if (item.ataque) secoes.push(`<section class="secao"><h3>Ataque</h3><div class="ataque">${escapar(item.ataque)}</div></section>`);
    secoes.push(`<section class="secao"><h3>Descrição</h3>${item.descricao ? paragrafos(item.descricao) : '<p class="pendente">Descrição ainda não cadastrada.</p>'}</section>`);
    if (item.propriedades) secoes.push(`<section class="secao"><h3>Propriedades</h3>${paragrafos(item.propriedades)}</section>`);
    if (item.duvida) secoes.push(`<section class="secao"><h3>A confirmar</h3><p class="duvida">${escapar(item.duvida)}</p></section>`);
    if (item.justificativa) secoes.push(`<section class="secao"><h3>Base do preço</h3><p class="justificativa">${escapar(item.justificativa)}</p></section>`);

    $("ficha").innerHTML = `
      <button type="button" class="voltar" data-acao="voltar">← Voltar para a lista</button>
      <header class="ficha-topo"><h2>${escapar(item.nome)}</h2><p class="ficha-linha-sub">${escapar(sub)}</p></header>
      <div class="ficha-corpo"><div class="tags">${tags}</div><div class="caixas">${caixas}</div>${secoes.join("")}</div>`;
  }

  function selecionar(id, { rolar = false, abrirNoCelular = false } = {}) {
    estado.selecionado = id;
    marcarSelecionado();
    renderFicha();
    $("ficha").scrollTop = 0;
    if (rolar) $(`linha-${id}`)?.scrollIntoView({ block: "nearest" });
    if (abrirNoCelular && matchMedia("(max-width: 760px)").matches) document.body.classList.add("ficha-aberta");
  }

  // ---------- Sugestões da busca ----------

  function sugestoes() {
    const { termos } = interpretar(estado.busca);
    if (!termos.length) return [];
    return estado.vista
      .filter((i) => estado.categoria === null || i.categoria_id === estado.categoria)
      .map((i) => ({ item: i, ...relevancia(i, termos) }))
      .filter((s) => s.pontos)
      .filter((s, _, todas) => !s.aproximado || todas.every((t) => t.aproximado))
      .sort((a, b) => b.pontos - a.pontos || a.item.ordem - b.item.ordem)
      .slice(0, 7)
      .map((s) => s.item);
  }

  function renderSugestoes() {
    const lista = document.activeElement === $("busca") ? sugestoes() : [];
    const ul = $("sugestoes");
    const termos = interpretar(estado.busca).termos;
    ul.hidden = !lista.length;
    $("busca").setAttribute("aria-expanded", String(!!lista.length));
    if (estado.sugestaoAtiva >= lista.length) estado.sugestaoAtiva = -1;
    ul.innerHTML = lista
      .map((i, n) => `<li role="option" id="sug-${n}" data-id="${i.id}" aria-selected="${n === estado.sugestaoAtiva}">
        <span><span>${destacar(i.nome, termos)}</span><br><span class="s-cat">${escapar(i.categoria)}</span></span>
        <span class="s-preco">${escapar(precoTexto(i))}</span></li>`)
      .join("");
    if (estado.sugestaoAtiva >= 0) $("busca").setAttribute("aria-activedescendant", `sug-${estado.sugestaoAtiva}`);
    else $("busca").removeAttribute("aria-activedescendant");
  }

  function escolherSugestao(id) {
    estado.sugestaoAtiva = -1;
    $("sugestoes").hidden = true;
    $("busca").setAttribute("aria-expanded", "false");
    if (!estado.visiveis.some((i) => i.id === id)) { estado.busca = $("busca").value = ""; render(); }
    selecionar(id, { rolar: true, abrirNoCelular: true });
  }

  // ---------- Seletor de categorias ----------

  function renderCategorias() {
    const contagem = new Map();
    for (const i of estado.itens) contagem.set(i.categoria_id, (contagem.get(i.categoria_id) || 0) + 1);
    const opcao = (id, nome, n) =>
      `<button type="button" role="option" class="opcao" data-id="${id ?? ""}" aria-selected="${estado.categoria === id}"><span>${escapar(nome)}</span><span class="n">${n}</span></button>`;
    $("painel-categorias").innerHTML =
      opcao(null, "Todas as categorias", estado.itens.length) +
      estado.categorias.map((c) => opcao(c.id, c.nome, contagem.get(c.id) || 0)).join("");
    const atual = estado.categorias.find((c) => c.id === estado.categoria);
    $("categoria-atual").textContent = atual ? atual.nome : "Todas as categorias";
  }

  function abrirPainel(abrir) {
    $("painel-categorias").hidden = !abrir;
    $("botao-categoria").setAttribute("aria-expanded", String(abrir));
    if (abrir) ($("painel-categorias").querySelector('[aria-selected="true"]') || $("painel-categorias").firstElementChild)?.focus();
  }

  function escolherCategoria(id) {
    estado.categoria = id;
    renderCategorias();
    abrirPainel(false);
    $("botao-categoria").focus();
    render();
  }

  // ---------- Reinos ----------

  // Aplica os preços do reino escolhido sobre o preço geral do catálogo.
  function aplicarReino() {
    const reinoId = estado.reino?.id;
    const regionais = new Map(estado.regionais.filter((r) => r.reino_id === reinoId).map((r) => [r.item_id, r]));
    estado.vista = estado.itens.map((i) => {
      const r = regionais.get(i.id);
      if (!r) return { ...i, semCotacao: false, notaReino: null, precoGeral: i.preco };
      return {
        ...i,
        preco: r.status === "disponivel" ? Number(r.preco) : null,
        esgotado: r.status === "esgotado",
        semCotacao: r.status === "sem_cotacao",
        palpite: r.palpite || i.palpite,
        notaReino: r.nota,
        precoGeral: i.preco,
      };
    });
  }

  function renderReinos() {
    $("abas-reinos").innerHTML = estado.reinos
      .map((r) => `<button type="button" role="tab" class="aba" data-id="${r.id}" aria-selected="${estado.reino?.id === r.id}">${escapar(r.nome)}</button>`)
      .join("");
    $("contexto-reino").textContent = estado.reino?.descricao || "";
  }

  function escolherReino(id, atualizarEndereco = true) {
    estado.reino = estado.reinos.find((r) => r.id === id) || estado.reinos[0] || null;
    if (atualizarEndereco && estado.reino) history.replaceState(null, "", `#${normalizar(estado.reino.nome)}`);
    aplicarReino();
    renderReinos();
    render();
  }

  // ---------- Dados ----------

  async function buscar(caminho) {
    const r = await fetch(`${cfg.supabaseUrl}/rest/v1/${caminho}`, { headers: { apikey: cfg.supabaseKey } });
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    return r.json();
  }

  async function iniciar() {
    try {
      const [categorias, itens, reinos, regionais] = await Promise.all([
        buscar("categorias?select=id,nome,ordem&order=ordem"),
        buscar("itens?select=id,categoria_id,nome,preco,unidade,esgotado,descricao,ordem,tags,peso_kg,fonte,ataque,propriedades,palpite,justificativa,duvida&order=ordem"),
        buscar("reinos?select=id,nome,ordem,descricao&order=ordem"),
        buscar("precos_regionais?select=item_id,reino_id,status,preco,palpite,nota"),
      ]);
      estado.reinos = reinos;
      estado.regionais = regionais;
      const nomes = new Map(categorias.map((c) => [c.id, c.nome]));
      estado.categorias = categorias;
      estado.itens = itens.map((i) => {
        const categoria = nomes.get(i.categoria_id) || "";
        const nome = normalizar(i.nome);
        const resto = normalizar(`${categoria} ${(i.tags || []).join(" ")} ${i.descricao || ""} ${i.propriedades || ""}`);
        return {
          ...i, categoria, preco: i.preco === null ? null : Number(i.preco),
          peso_kg: i.peso_kg === null || i.peso_kg === undefined ? null : Number(i.peso_kg), tags: i.tags || [],
          _nome: nome, _resto: resto,
          _palavrasNome: nome.split(/[^a-z0-9]+/).filter(Boolean),
          _palavrasResto: resto.split(/[^a-z0-9]+/).filter(Boolean),
        };
      });
      renderCategorias();
      const doEndereco = reinos.find((r) => normalizar(r.nome) === decodeURIComponent(location.hash.slice(1)));
      escolherReino((doEndereco || reinos[0])?.id, false);
    } catch (e) {
      console.error(e);
      $("resumo").textContent = "";
      $("lista").innerHTML = '<p class="erro">Não foi possível carregar o catálogo. Tente recarregar a página.</p>';
    }
  }

  // ---------- Eventos ----------

  const numeroOuNulo = (v) => (v === "" ? null : Number(v));

  $("busca").addEventListener("input", (e) => { estado.busca = e.target.value; estado.sugestaoAtiva = -1; render(); renderSugestoes(); });
  $("busca").addEventListener("focus", renderSugestoes);
  $("busca").addEventListener("blur", () => setTimeout(() => { $("sugestoes").hidden = true; $("busca").setAttribute("aria-expanded", "false"); }, 150));
  $("busca").addEventListener("keydown", (e) => {
    const itens = $("sugestoes").querySelectorAll("li");
    if (e.key === "ArrowDown" && itens.length) { e.preventDefault(); estado.sugestaoAtiva = (estado.sugestaoAtiva + 1) % itens.length; renderSugestoes(); }
    else if (e.key === "ArrowUp" && itens.length) { e.preventDefault(); estado.sugestaoAtiva = (estado.sugestaoAtiva - 1 + itens.length) % itens.length; renderSugestoes(); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (estado.sugestaoAtiva >= 0 && itens[estado.sugestaoAtiva]) escolherSugestao(Number(itens[estado.sugestaoAtiva].dataset.id));
      else { $("sugestoes").hidden = true; $("busca").setAttribute("aria-expanded", "false"); }
    } else if (e.key === "Escape") {
      if (!$("sugestoes").hidden) { $("sugestoes").hidden = true; $("busca").setAttribute("aria-expanded", "false"); }
      else { e.target.value = ""; estado.busca = ""; render(); }
    }
  });
  $("sugestoes").addEventListener("mousedown", (e) => {
    const li = e.target.closest("li");
    if (li) { e.preventDefault(); escolherSugestao(Number(li.dataset.id)); }
  });

  $("abas-reinos").addEventListener("click", (e) => {
    const aba = e.target.closest(".aba");
    if (aba) escolherReino(Number(aba.dataset.id));
  });
  $("abas-reinos").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = estado.reinos.indexOf(estado.reino);
    const prox = estado.reinos[(i + (e.key === "ArrowRight" ? 1 : -1) + estado.reinos.length) % estado.reinos.length];
    escolherReino(prox.id);
    $("abas-reinos").querySelector('[aria-selected="true"]')?.focus();
  });

  $("botao-categoria").addEventListener("click", () => abrirPainel($("painel-categorias").hidden));
  $("painel-categorias").addEventListener("click", (e) => {
    const b = e.target.closest(".opcao");
    if (b) escolherCategoria(b.dataset.id === "" ? null : Number(b.dataset.id));
  });
  $("painel-categorias").addEventListener("keydown", (e) => {
    const opcoes = [...$("painel-categorias").querySelectorAll(".opcao")];
    const i = opcoes.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); opcoes[Math.min(i + 1, opcoes.length - 1)].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); opcoes[Math.max(i - 1, 0)].focus(); }
    else if (e.key === "Escape") { abrirPainel(false); $("botao-categoria").focus(); }
  });
  document.addEventListener("click", (e) => {
    if (!$("painel-categorias").hidden && !e.target.closest(".seletor")) abrirPainel(false);
  });

  $("preco-min").addEventListener("input", (e) => { estado.precoMin = numeroOuNulo(e.target.value); render(); });
  $("preco-max").addEventListener("input", (e) => { estado.precoMax = numeroOuNulo(e.target.value); render(); });
  $("ordenar").addEventListener("change", (e) => { estado.ordenar = e.target.value; render(); });
  $("esconder-esgotados").addEventListener("change", (e) => { estado.esconderEsgotados = e.target.checked; render(); });

  // Remover um filtro ativo clicando na etiqueta.
  $("ativos").addEventListener("click", (e) => {
    const tag = e.target.closest(".tag-filtro");
    if (!tag) return;
    const limparDaBusca = (re) => { estado.busca = $("busca").value = normalizar(estado.busca).replace(re, " ").replace(/\s+/g, " ").trim(); };
    if (tag.dataset.tipo === "categoria") escolherCategoria(null);
    if (tag.dataset.tipo === "preco") {
      estado.precoMin = estado.precoMax = null;
      $("preco-min").value = $("preco-max").value = "";
      limparDaBusca(/(\d+(?:[.,]\d+)?\s*(?:-|a|ate)\s*\d+(?:[.,]\d+)?|(?:<=?|>=?|ate|max(?:imo)?|min(?:imo)?|abaixo de|acima de|menos de|mais de|a partir de)\s*\d+(?:[.,]\d+)?)/g);
    }
    if (tag.dataset.tipo === "estado") {
      estado.esconderEsgotados = $("esconder-esgotados").checked = false;
      limparDaBusca(/\besgotad\w*|\b(?:disponiv\w*|em estoque)/g);
    }
    render();
  });

  $("lista").addEventListener("click", (e) => {
    const linha = e.target.closest(".linha");
    if (linha) selecionar(Number(linha.dataset.id), { abrirNoCelular: true });
  });
  $("lista").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = estado.visiveis.findIndex((x) => x.id === estado.selecionado);
    const prox = estado.visiveis[Math.max(0, Math.min(estado.visiveis.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (prox) selecionar(prox.id, { rolar: true });
  });
  $("ficha").addEventListener("click", (e) => {
    if (e.target.closest('[data-acao="voltar"]')) document.body.classList.remove("ficha-aberta");
  });

  // Atalho "/" para focar a busca.
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) { e.preventDefault(); $("busca").focus(); }
  });

  iniciar();
})();
