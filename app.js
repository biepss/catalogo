(function () {
  const cfg = window.CATALOGO_CONFIG;
  const estado = { itens: [], categorias: [], categoria: null, busca: "", ordenar: "catalogo", esconderEsgotados: false };

  const $ = (id) => document.getElementById(id);
  const normalizar = (t) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const formatoPreco = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 1 });

  function destacar(texto, termos) {
    const seguro = escapar(texto);
    if (!termos.length) return seguro;
    // Destaca ignorando acentos: mapeia posições do texto normalizado para o original.
    const norm = normalizar(texto);
    const marcas = new Array(texto.length).fill(false);
    for (const termo of termos) {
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
    return `${formatoPreco.format(meses)} ${meses === 1 ? "salário" : "salários"} médios`;
  }

  function precoHtml(item) {
    if (item.esgotado) return '<span class="selo-esgotado">Esgotado</span>';
    const unidade = item.unidade ? ` / ${escapar(item.unidade)}` : "";
    const sal = textoSalario(item.preco);
    return `T$ ${formatoPreco.format(item.preco)}${unidade}${sal ? `<span class="salario">${sal}</span>` : ""}`;
  }

  function filtrar() {
    const termos = normalizar(estado.busca).split(/\s+/).filter(Boolean);
    let lista = estado.itens.filter((i) => {
      if (estado.categoria !== null && i.categoria_id !== estado.categoria) return false;
      if (estado.esconderEsgotados && i.esgotado) return false;
      if (!termos.length) return true;
      const alvo = normalizar(`${i.nome} ${i.categoria} ${i.descricao || ""}`);
      return termos.every((t) => alvo.includes(t));
    });
    const porPreco = (dir) => (a, b) => {
      if (a.esgotado !== b.esgotado) return a.esgotado ? 1 : -1;
      return dir * ((a.preco ?? 0) - (b.preco ?? 0)) || a.nome.localeCompare(b.nome, "pt-BR");
    };
    if (estado.ordenar === "nome") lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    else if (estado.ordenar === "preco-asc") lista.sort(porPreco(1));
    else if (estado.ordenar === "preco-desc") lista.sort(porPreco(-1));
    return { lista, termos };
  }

  function linhaHtml(item, termos, mostrarCategoria) {
    const cat = mostrarCategoria ? `<span class="cat">${escapar(item.categoria)}</span>` : "";
    const desc = item.descricao ? `<div class="desc">${destacar(item.descricao, termos)}</div>` : "";
    return `<div class="item"><div class="nome">${destacar(item.nome, termos)}${cat}</div><div class="preco">${precoHtml(item)}</div>${desc}</div>`;
  }

  function render() {
    const { lista, termos } = filtrar();
    const esgotados = lista.filter((i) => i.esgotado).length;
    $("resumo").textContent = lista.length
      ? `${lista.length} ${lista.length === 1 ? "item" : "itens"}${esgotados ? `, ${esgotados} esgotado${esgotados > 1 ? "s" : ""}` : ""}`
      : "";
    if (!lista.length) { $("lista").innerHTML = '<p class="vazio">Nenhum item encontrado.</p>'; return; }

    if (estado.ordenar === "catalogo") {
      const grupos = new Map();
      for (const i of lista) { if (!grupos.has(i.categoria_id)) grupos.set(i.categoria_id, []); grupos.get(i.categoria_id).push(i); }
      $("lista").innerHTML = estado.categorias
        .filter((c) => grupos.has(c.id))
        .map((c) => `<section class="grupo"><h2>${escapar(c.nome)}</h2><div class="tabela">${grupos.get(c.id).map((i) => linhaHtml(i, termos, false)).join("")}</div></section>`)
        .join("");
    } else {
      $("lista").innerHTML = `<section class="grupo"><div class="tabela">${lista.map((i) => linhaHtml(i, termos, estado.categoria === null)).join("")}</div></section>`;
    }
  }

  function renderCategorias() {
    const contagem = new Map();
    for (const i of estado.itens) contagem.set(i.categoria_id, (contagem.get(i.categoria_id) || 0) + 1);
    const chip = (id, nome, n) =>
      `<button type="button" class="chip" data-id="${id ?? ""}" aria-pressed="${estado.categoria === id}">${escapar(nome)}<span class="n">${n}</span></button>`;
    $("categorias").innerHTML = chip(null, "Todas", estado.itens.length) + estado.categorias.map((c) => chip(c.id, c.nome, contagem.get(c.id) || 0)).join("");
  }

  async function buscar(caminho) {
    const r = await fetch(`${cfg.supabaseUrl}/rest/v1/${caminho}`, { headers: { apikey: cfg.supabaseKey } });
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    return r.json();
  }

  async function iniciar() {
    try {
      const [categorias, itens] = await Promise.all([
        buscar("categorias?select=id,nome,ordem&order=ordem"),
        buscar("itens?select=id,categoria_id,nome,preco,unidade,esgotado,descricao,ordem&order=ordem"),
      ]);
      const nomes = new Map(categorias.map((c) => [c.id, c.nome]));
      estado.categorias = categorias;
      estado.itens = itens.map((i) => ({ ...i, preco: i.preco === null ? null : Number(i.preco), categoria: nomes.get(i.categoria_id) || "" }));
      renderCategorias();
      render();
    } catch (e) {
      console.error(e);
      $("resumo").textContent = "";
      $("lista").innerHTML = '<p class="erro">Não foi possível carregar o catálogo. Tente recarregar a página.</p>';
    }
  }

  $("busca").addEventListener("input", (e) => { estado.busca = e.target.value; render(); });
  $("ordenar").addEventListener("change", (e) => { estado.ordenar = e.target.value; render(); });
  $("esconder-esgotados").addEventListener("change", (e) => { estado.esconderEsgotados = e.target.checked; render(); });
  $("categorias").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    estado.categoria = b.dataset.id === "" ? null : Number(b.dataset.id);
    renderCategorias();
    render();
  });

  iniciar();
})();
