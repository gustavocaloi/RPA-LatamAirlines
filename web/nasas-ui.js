/* Abas, calendário, rotas agrupadas e watchlist. Reutiliza o spark da lista. */
(function () {
  const Nas = window.NasAsas;
  if (!Nas) return;

  const MESES = [
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
  ];
  const ROTULO_SITUACAO = {
    excelente: "Excelente",
    bom: "Bom",
    acima: "Acima do bom",
    evitar: "Evitar",
  };
  let deps = null;
  let store = null;
  let aba = "lista";
  let mesCursor = null;
  let diaAberto = null;
  let popupGeracao = 0;
  const gruposRecolhidos = new Set();
  let ordemRotas = "data";
  let ordemWatch = "data";

  function dinheiro(valor) {
    return deps.formatMoney(valor);
  }

  function dataLabel(iso) {
    return deps.formatIsoDate(iso);
  }

  function feedback(texto) {
    const alvo = document.querySelector("dialog[open] [role=status]") || document.querySelector("#feedback");
    if (!alvo) return;
    alvo.hidden = !texto;
    alvo.textContent = texto || "";
    if (texto) window.setTimeout(() => {
      if (alvo.textContent === texto) alvo.hidden = true;
    }, 2200);
  }

  let ids = new Set();
  let indiceWatch = new Map();
  let consultaWatch = 0;

  function pintarEstrela(botao) {
    const ativo = ids.has(botao.dataset.id);
    botao.classList.toggle("ativo", ativo);
    botao.setAttribute("aria-pressed", String(ativo));
    botao.title = ativo ? "Remover monitoramento" : "Monitorar";
    botao.setAttribute("aria-label", `${botao.title} ${botao.dataset.rotulo}`);
    botao.textContent = ativo ? "★" : "☆";
  }

  function sincronizar(estado) {
    ids = new Set(estado.itens.map(item => item.id));
    document.querySelector("#watch-count").textContent = String(ids.size);
    document.querySelectorAll(".vigia").forEach(pintarEstrela);
  }

  function vigia(entrada, rotulo) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "vigia";
    botao.dataset.id = entrada.id;
    botao.dataset.rotulo = rotulo;
    pintarEstrela(botao);
    botao.addEventListener("click", evento => {
      evento.stopPropagation();
      const resultado = store.alternar(entrada);
      sincronizar(resultado.estado);
      feedback(resultado.acao === "adicionado" ? "Adicionado ao monitoramento." : "Monitoramento removido.");
      if (aba === "watch") renderWatch();
      if (aba === "calendario") renderCalendario();
    });
    return botao;
  }

  function selecionarAba(proxima) {
    if (proxima !== "calendario") document.querySelector("#cal-popup")?.close();
    aba = proxima;
    document.querySelectorAll("[data-aba]").forEach((botao) => {
      const ativa = botao.dataset.aba === aba;
      botao.setAttribute("aria-selected", ativa ? "true" : "false");
    });
    document.querySelectorAll("[data-painel]").forEach((painel) => {
      painel.hidden = painel.dataset.painel !== aba;
    });
    render();
  }

  function renderRotas() {
    const painel = document.querySelector("#painel-rotas");
    if (!painel) return;
    const grupos = Nas.ordenarGrupos(Nas.agruparTrechos(deps.getTrechos()), ordemRotas);
    painel.replaceChildren();

    const barra = document.createElement("div");
    barra.className = "barra-aba";
    const rotulo = document.createElement("label");
    rotulo.className = "ordenar";
    rotulo.append("Ordenar por ");
    const select = document.createElement("select");
    select.innerHTML = '<option value="data">data da ida</option><option value="preco">menor preço</option>';
    select.value = ordemRotas;
    select.addEventListener("change", () => {
      ordemRotas = select.value;
      renderRotas();
    });
    rotulo.append(select);
    barra.append(rotulo);
    painel.append(barra);

    if (!grupos.length) {
      painel.append(vazio("Nenhuma rota encontrada com os filtros atuais."));
      return;
    }

    const lista = document.createElement("div");
    lista.className = "cards";
    for (const grupo of grupos) {
      lista.append(cardRota(grupo));
    }
    painel.append(lista);
  }

  function botaoData(data) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "data-rota";
    botao.textContent = dataLabel(data);
    botao.setAttribute("aria-haspopup", "dialog");
    botao.setAttribute("aria-label", `Ver consultas de ${botao.textContent}`);
    botao.addEventListener("click", () => preencherPopup({ data }));
    return botao;
  }

  function cardRota(grupo) {
    const card = document.createElement("article");
    card.className = "card";
    const topo = document.createElement("div");
    topo.className = "card-topo";
    const titulo = document.createElement("div");
    const rota = document.createElement("strong");
    rota.textContent = grupo.tipo === "grupo" ? "SJP ↔ SAO" : `${grupo.origem} → ${grupo.destino}`;
    const datas = document.createElement("span");
    datas.append(botaoData(grupo.data_voo));
    if (grupo.data_volta) datas.append(" a ", botaoData(grupo.data_volta));
    titulo.append(rota, datas);
    const acoes = document.createElement("div");
    acoes.className = "card-acoes";
    acoes.append(
      vigia(grupo.tipo === "grupo" ? Nas.itemDeGrupo(grupo) : Nas.itemDeTrecho(grupo.pernas[0], "rotas"), titulo.textContent)
    );
    topo.append(titulo, acoes);

    const preco = document.createElement("p");
    preco.className = "card-preco";
    preco.textContent = grupo.tipo === "grupo" ? `Total ${dinheiro(grupo.total)}` : dinheiro(grupo.total);

    const spark = document.createElement("div");
    spark.className = "card-spark";
    spark.append(deps.criarSpark(grupo.precos || []));

    card.append(topo, preco, spark, composicao(grupo));
    if (grupo.tipo === "grupo") {
      const aberto = !gruposRecolhidos.has(grupo.id);
      card.classList.add("composto");
      if (aberto) card.classList.add("aberto");
      card.tabIndex = 0;
      card.setAttribute("aria-expanded", aberto ? "true" : "false");
      const alternar = () => {
        if (gruposRecolhidos.has(grupo.id)) gruposRecolhidos.delete(grupo.id);
        else gruposRecolhidos.add(grupo.id);
        card.classList.toggle("aberto");
        card.setAttribute("aria-expanded", String(!gruposRecolhidos.has(grupo.id)));
        card.querySelector(".card-detalhe").hidden = gruposRecolhidos.has(grupo.id);
      };
      card.addEventListener("click", (evento) => {
        if (evento.target.closest("button")) return;
        alternar();
      });
      card.addEventListener("keydown", (evento) => {
        if (evento.target.closest("button")) return;
        if (evento.key !== "Enter" && evento.key !== " ") return;
        evento.preventDefault();
        alternar();
      });
      card.querySelector(".card-detalhe").hidden = !aberto;
    }
    return card;
  }

  function composicao(grupo) {
    const detalhe = document.createElement("div");
    detalhe.className = "card-detalhe";
    for (const perna of grupo.pernas) {
      const linha = document.createElement("p");
      linha.className = "comp-linha";
      const texto = document.createElement("span");
      texto.className = "comp-texto";
      texto.append(`${perna.origem} → ${perna.destino} · `, botaoData(perna.data_voo), ` · ${dinheiro(perna.ultimo_preco)}`);
      linha.append(texto);
      if (perna.situacao) {
        const badge = document.createElement("span");
        const rotulo = ROTULO_SITUACAO[perna.situacao] || perna.situacao;
        badge.className = `badge ${perna.situacao}`;
        badge.textContent = rotulo;
        badge.title = rotulo;
        linha.append(badge);
      }
      detalhe.append(linha);
    }
    return detalhe;
  }

  function vazio(texto) {
    const p = document.createElement("p");
    p.className = "vazio-aba";
    p.textContent = texto;
    return p;
  }

  function garantirMes() {
    if (mesCursor) return;
    const trechos = deps.getTrechos();
    const base = trechos[0]?.data_voo || new Date().toISOString().slice(0, 10);
    const [ano, mes] = base.split("-").map(Number);
    mesCursor = { ano, mes };
  }

  function renderCalendario() {
    const painel = document.querySelector("#painel-calendario");
    if (!painel) return;
    garantirMes();
    const grade = Nas.calendarioMes(deps.getTrechos(), mesCursor.ano, mesCursor.mes);
    painel.replaceChildren();

    const nav = document.createElement("div");
    nav.className = "cal-nav";
    const anterior = document.createElement("button");
    anterior.type = "button";
    anterior.className = "ghost";
    anterior.textContent = "Mês anterior";
    anterior.addEventListener("click", () => {
      const data = new Date(mesCursor.ano, mesCursor.mes - 2, 1);
      mesCursor = { ano: data.getFullYear(), mes: data.getMonth() + 1 };
      diaAberto = null;
      renderCalendario();
    });
    const titulo = document.createElement("strong");
    titulo.textContent = `${MESES[mesCursor.mes - 1]} ${mesCursor.ano}`;
    const proximo = document.createElement("button");
    proximo.type = "button";
    proximo.className = "ghost";
    proximo.textContent = "Próximo mês";
    proximo.addEventListener("click", () => {
      const data = new Date(mesCursor.ano, mesCursor.mes, 1);
      mesCursor = { ano: data.getFullYear(), mes: data.getMonth() + 1 };
      diaAberto = null;
      renderCalendario();
    });
    nav.append(anterior, titulo, proximo);
    painel.append(nav);

    const semana = document.createElement("div");
    semana.className = "cal-semana";
    for (const nome of ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]) {
      const celula = document.createElement("span");
      celula.textContent = nome;
      semana.append(celula);
    }
    painel.append(semana);

    const grelha = document.createElement("div");
    grelha.className = "cal-grade";
    for (let i = 0; i < grade.offset; i += 1) {
      const vazioDia = document.createElement("div");
      vazioDia.className = "cal-dia cal-fora";
      grelha.append(vazioDia);
    }
    for (const dia of grade.dias) {
      const celula = document.createElement("button");
      celula.type = "button";
      celula.className = "cal-dia";
      if (dia.semInformacao) celula.classList.add("sem-info");
      else if (dia.referencia && dia.referencia.situacao) celula.classList.add(dia.referencia.situacao);
      if (diaAberto === dia.data) celula.classList.add("aberto");
      const monitorado = dia.trechos.some((trecho) => ids.has(Nas.idMonitoramento(trecho, "calendario")));
      if (monitorado) celula.classList.add("monitorado");
      const valor = dia.menor == null ? "Sem informação" : dinheiro(dia.menor);
      celula.setAttribute("aria-label", `${dataLabel(dia.data)} · ${valor}`);
      celula.title = valor;
      celula.disabled = dia.semInformacao;
      const numero = document.createElement("span");
      numero.className = "cal-num";
      numero.textContent = dia.dia;
      const preco = document.createElement("span");
      preco.className = "cal-preco";
      if (dia.menor == null) preco.textContent = "—";
      else {
        const moeda = document.createElement("span");
        moeda.textContent = "R$";
        preco.append(moeda, " ", dia.menor.toLocaleString("pt-BR", { minimumFractionDigits: 2, useGrouping: false }));
      }
      celula.append(numero, preco);
      celula.addEventListener("click", () => abrirDia(dia));
      grelha.append(celula);
    }
    painel.append(grelha);
  }

  function popupCalendario() {
    let dialog = document.querySelector("#cal-popup");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "cal-popup";
    dialog.className = "cal-popup";
    dialog.addEventListener("click", (evento) => {
      if (evento.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
      popupGeracao += 1;
      if (diaAberto == null) return;
      diaAberto = null;
      renderCalendario();
    });
    document.body.append(dialog);
    return dialog;
  }

  function abrirDia(dia) {
    if (!dia.trechos.length) return;
    const dialog = popupCalendario();
    if (diaAberto === dia.data && dialog.open) {
      diaAberto = null;
      dialog.close();
      renderCalendario();
      return;
    }
    diaAberto = dia.data;
    renderCalendario();
    preencherPopup(dia);
  }

  async function preencherPopup(dia, contexto = "calendario") {
    const geracao = ++popupGeracao;
    const dialog = popupCalendario();
    const caixa = document.createElement("div");
    caixa.className = "cal-popup-caixa";
    const topo = document.createElement("div");
    topo.className = "cal-popup-topo";
    const titulo = document.createElement("strong");
    titulo.textContent = dataLabel(dia.data);
    dialog.setAttribute("aria-label", `Histórico de ${titulo.textContent}`);
    const fechar = document.createElement("button");
    fechar.type = "button";
    fechar.className = "ghost";
    fechar.textContent = "Fechar";
    fechar.addEventListener("click", () => dialog.close());
    topo.append(titulo, fechar);
    const aviso = document.createElement("div");
    aviso.setAttribute("role", "status");
    aviso.className = "meta";
    caixa.append(topo, aviso);

    const status = document.createElement("p");
    status.className = "meta carregando";
    status.textContent = "Lendo o histórico…";
    caixa.append(status);
    dialog.replaceChildren(caixa);
    if (!dialog.open) dialog.showModal();

    try {
      const trechos = await deps.buscarDia(dia.data);
      if (geracao !== popupGeracao || !dialog.open) return;
      const selecionados = dia.trechos && new Set(dia.trechos.map(Nas.idTrecho));
      const visiveis = selecionados ? trechos.filter(t => selecionados.has(Nas.idTrecho(t))) : trechos;
      status.remove();
      if (!visiveis.length) caixa.append(vazio("Sem informação de preço nesta data."));
      for (const trecho of visiveis) caixa.append(blocoTrecho(trecho, contexto));
    } catch (falha) {
      if (geracao !== popupGeracao) return;
      status.classList.remove("carregando");
      status.textContent = falha.message || "Não foi possível abrir o histórico.";
    }
  }

  function blocoTrecho(trecho, contexto = "calendario") {
    const bloco = document.createElement("section");
    bloco.className = "cal-popup-trecho";
    const rota = document.createElement("div");
    rota.className = "cal-popup-rota";
    const nome = document.createElement("div");
    const titulo = document.createElement("strong");
    titulo.textContent = `${trecho.origem} → ${trecho.destino} · ${dinheiro(trecho.ultimo_preco)}`;
    const data = document.createElement("div");
    data.className = "meta";
    data.textContent = dataLabel(trecho.data_voo);
    nome.append(data, titulo);
    if (trecho.situacao) {
      const badge = document.createElement("span");
      badge.className = `badge ${trecho.situacao}`;
      badge.textContent = ROTULO_SITUACAO[trecho.situacao] || trecho.situacao;
      nome.append(badge);
    }
    rota.append(
      nome,
      vigia(Nas.itemDeTrecho(trecho, contexto), `${trecho.origem} ${trecho.destino} ${trecho.data_voo_label || dataLabel(trecho.data_voo)}`)
    );
    bloco.append(rota, deps.criarSpark(trecho.precos));
    bloco.append(deps.criarPainel(trecho));
    return bloco;
  }

  function renderWatch() {
    const painel = document.querySelector("#painel-watch");
    if (!painel) return;
    const estado = store.ler();
    painel.replaceChildren();
    const barra = document.createElement("div");
    barra.className = "barra-aba";
    const rotulo = document.createElement("label");
    rotulo.className = "ordenar";
    rotulo.append("Ordenar por ");
    const select = document.createElement("select");
    select.innerHTML = [
      '<option value="data">data do voo</option>',
      '<option value="preco">menor preço atual</option>',
      '<option value="queda">maior redução percentual</option>',
    ].join("");
    select.value = ordemWatch;
    select.addEventListener("change", () => {
      ordemWatch = select.value;
      renderWatch();
    });
    rotulo.append(select);
    const limpar = document.createElement("button");
    limpar.type = "button";
    limpar.className = "ghost";
    limpar.textContent = "Limpar tudo";
    limpar.disabled = estado.itens.length === 0;
    limpar.addEventListener("click", () => {
      if (!window.confirm("Remover todos os monitoramentos deste navegador?")) return;
      store.limpar();
      feedback("Monitoramentos removidos.");
      sincronizar(store.ler());
      renderWatch();
    });
    barra.append(rotulo, limpar);
    painel.append(barra);

    if (!estado.itens.length) {
      const instrucao = vazio("Use a estrela na lista, em uma rota ou no calendário para acompanhar os preços aqui.");
      instrucao.classList.add("sem-monitoramentos");
      const titulo = document.createElement("strong");
      titulo.textContent = "Nenhuma data monitorada ainda";
      instrucao.prepend(titulo);
      painel.append(instrucao);
      return;
    }

    const lista = document.createElement("div");
    lista.className = "monitoramentos";
    for (const item of Nas.ordenarMonitoramentos(estado.itens, ordemWatch)) {
      const fonte = Nas.resolverMonitoramento(item, indiceWatch);
      const bloco = document.createElement("div");
      bloco.dataset.contexto = item.contexto;
      if (!fonte) {
        const datas = [item.data_voo, item.data_volta].filter(Boolean).map(dataLabel).join(" a ");
        const rota = `${item.origem} ${item.tipo === "grupo" ? "↔" : "→"} ${item.destino} · ${datas}`;
        const aviso = vazio(`${rota} · Sem atualização. Último valor salvo ${dinheiro(item.ultimo_preco)}`);
        aviso.append(vigia(item, rota));
        bloco.append(aviso);
      } else {
        const componente = item.contexto === "rotas" ? cardRota
          : item.contexto === "calendario" ? blocoTrecho : deps.cardTrecho;
        bloco.append(componente(fonte));
      }
      const nota = document.createElement("p");
      nota.className = "meta";
      nota.textContent = `Ao monitorar · ${dinheiro(item.preco_original)}`;
      const variacao = Nas.variacaoDaFonte(fonte);
      if (variacao.absoluta != null) {
        const delta = document.createElement("span");
        delta.className = `delta-${deps.classeDelta(variacao.absoluta)}`;
        const percentual = variacao.percentual == null ? "" : ` (${variacao.percentual.toLocaleString("pt-BR")}%)`;
        delta.textContent = `${deps.formatDelta(variacao.absoluta)}${percentual}`;
        nota.append(" · Última variação ", delta);
      }
      bloco.append(nota);
      lista.append(bloco);
    }
    painel.append(lista);
  }

  async function atualizarWatch() {
    const geracao = ++consultaWatch;
    const { itens } = store.ler();
    if (!itens.length) return renderWatch();
    const painel = document.querySelector("#painel-watch");
    const status = vazio("Atualizando tarifas…");
    status.classList.add("carregando");
    painel.replaceChildren(status);
    try {
      const trechos = await deps.buscarMonitorados(itens);
      if (geracao !== consultaWatch || aba !== "watch") return;
      indiceWatch = new Map(trechos.map(trecho => [Nas.idTrecho(trecho), trecho]));
      sincronizar(store.atualizarComTrechos(trechos));
    } catch (erro) {
      if (geracao !== consultaWatch || aba !== "watch") return;
      indiceWatch = new Map(deps.getTrechos().map(trecho => [Nas.idTrecho(trecho), trecho]));
      feedback(erro.message || "Não foi possível atualizar o monitoramento.");
    }
    renderWatch();
  }

  let configPublicaMcp = null;

  async function urlMcpPublico() {
    if (!configPublicaMcp) {
      try {
        const resposta = await fetch("/api/config", { cache: "no-store" });
        if (resposta.ok) configPublicaMcp = await resposta.json();
      } catch {
        configPublicaMcp = {};
      }
    }
    if (configPublicaMcp.mcp_url) return configPublicaMcp.mcp_url;
    const base = (configPublicaMcp.public_base_url || window.location.origin).replace(/\/$/, "");
    return `${base}/mcp`;
  }

  function textoMcpJson(urlMcp) {
    return JSON.stringify(
      {
        mcpServers: {
          "nas-asas-da-tam": {
            url: urlMcp,
          },
        },
      },
      null,
      2,
    );
  }

  function textoPromptAgente(urlMcp) {
    const mcpJson = textoMcpJson(urlMcp);
    return [
      "Você vai instalar e usar o MCP público **Nas Asas da TAM** (histórico real de tarifas LATAM, trecho SJP↔SAO).",
      "",
      "## 1. Instalar o servidor MCP no Cursor",
      "",
      "Faça você mesmo a configuração (não peça ao usuário colar manualmente, a menos que não tenha permissão para editar arquivos):",
      "",
      "1. Abra ou crie o arquivo de configuração MCP do Cursor:",
      "   - preferência do projeto: `.cursor/mcp.json` na raiz do workspace aberto;",
      "   - ou global do usuário: `~/.cursor/mcp.json` (macOS/Linux) / `%USERPROFILE%\\.cursor\\mcp.json` (Windows).",
      "2. Se já existir `mcpServers`, **mescle** a entrada abaixo sem remover os outros servidores.",
      "3. Cole ou atualize exatamente esta entrada (URL pública desta instância):",
      "",
      mcpJson,
      "",
      "4. Salve o arquivo com JSON válido (vírgulas entre entradas, sem comentários).",
      "5. Peça ao usuário recarregar os servidores MCP no Cursor (Settings → MCP → Refresh) ou reiniciar o Cursor, se as tools não aparecerem.",
      "6. Confirme que as ferramentas `nasas_*` estão disponíveis antes de responder sobre preços.",
      "",
      "Transporte: HTTP Streamable MCP na URL acima (`url`, sem `command`). Não é necessário Bun, Python nem clone do repositório no cliente.",
      "",
      "## 2. Como usar depois de conectado",
      "",
      `Endpoint: ${urlMcp}`,
      "",
      "Ferramentas (chame pelos nomes exatos):",
      "- nasas_resumo_plataforma — aeroportos, intervalo de datas, última análise e totais",
      "- nasas_consultar_trechos — lista filtrada (origem, destino, data_de, data_ate, situacao)",
      "- nasas_detalhe_trecho — histórico completo: origem, destino, data_voo AAAA-MM-DD",
      "- nasas_rotas_agrupadas — ida SJP→SAO + volta SAO→SJP da mesma codigo_consulta",
      "- nasas_calendario_mes — menor preço e situação por dia no mês",
      "- nasas_melhores_oportunidades — trechos excelente/bom, menor preço primeiro",
      "",
      "## 3. Regras obrigatórias",
      "",
      "- **Não invente** preços, datas, horários de voo nem histórico; use apenas o retorno das tools.",
      "- Situação do preço: excelente, bom, acima, evitar (faixas-alvo gravadas no CSV).",
      "- Rotas agrupadas: some ida e volta **somente** com o mesmo codigo_consulta; não estime pernas faltantes.",
      "- A base não tem horário de partida, apenas a data do voo.",
      "- Se o MCP não estiver conectado, instale primeiro (seção 1) em vez de chutar valores.",
    ].join("\n");
  }

  async function copiarTexto(texto, botao) {
    const restaurar = botao.textContent;
    try {
      await navigator.clipboard.writeText(texto);
      botao.textContent = "Copiado!";
    } catch {
      botao.textContent = "Falhou — selecione e copie";
    }
    window.setTimeout(() => {
      botao.textContent = restaurar;
    }, 1800);
  }

  function blocoMcp(titulo, descricao, conteudo, extraClass) {
    const bloco = document.createElement("section");
    bloco.className = extraClass ? `mcp-bloco ${extraClass}` : "mcp-bloco";
    const h = document.createElement("h3");
    h.textContent = titulo;
    const p = document.createElement("p");
    p.textContent = descricao;
    const pre = document.createElement("pre");
    pre.className = "mcp-codigo";
    pre.textContent = conteudo;
    const acoes = document.createElement("div");
    acoes.className = "mcp-acoes";
    const copiar = document.createElement("button");
    copiar.type = "button";
    copiar.className = "copiar";
    copiar.textContent = "Copiar";
    copiar.addEventListener("click", () => copiarTexto(conteudo, copiar));
    acoes.append(copiar);
    bloco.append(h, p, pre, acoes);
    return bloco;
  }

  async function renderMcp() {
    const painel = document.querySelector("#painel-mcp");
    if (!painel) return;
    painel.replaceChildren();

    const carregando = document.createElement("p");
    carregando.className = "mcp-intro";
    carregando.textContent = "Carregando URL pública do MCP…";
    painel.append(carregando);

    const urlMcp = await urlMcpPublico();
    painel.replaceChildren();

    const ferramentas = document.createElement("section");
    ferramentas.className = "mcp-bloco";
    const fh = document.createElement("h3");
    fh.textContent = "Ferramentas do servidor";
    const lista = document.createElement("ul");
    lista.className = "mcp-lista";
    for (const item of [
      "<code>nasas_resumo_plataforma</code> — metadados e totais",
      "<code>nasas_consultar_trechos</code> — lista filtrada de trechos",
      "<code>nasas_detalhe_trecho</code> — histórico de um trecho",
      "<code>nasas_rotas_agrupadas</code> — pares ida/volta por consulta",
      "<code>nasas_calendario_mes</code> — calendário de menores preços",
      "<code>nasas_melhores_oportunidades</code> — excelente/bom, menor preço primeiro",
    ]) {
      const li = document.createElement("li");
      li.innerHTML = item;
      lista.append(li);
    }
    ferramentas.append(fh, lista);

    painel.append(
      blocoMcp(
        "Configuração MCP (Cursor)",
        "Cole em ~/.cursor/mcp.json (ou reinicie o Cursor após salvar).",
        textoMcpJson(urlMcp),
      ),
      blocoMcp(
        "Prompt para o agente",
        "Cole em um chat novo: o assistente deve configurar o mcp.json, recarregar o MCP e só então consultar tarifas.",
        textoPromptAgente(urlMcp),
        "mcp-bloco-prompt",
      ),
      ferramentas,
    );
  }

  function render() {
    if (aba === "rotas") renderRotas();
    if (aba === "calendario") renderCalendario();
    if (aba === "watch") atualizarWatch();
    if (aba === "mcp") renderMcp();
  }

  window.NasAsasUI = {
    iniciar(opcoes) {
      deps = opcoes;
      store = Nas.criarArmazenamento(window.localStorage);
      document.querySelectorAll("[data-aba]").forEach((botao) => {
        botao.addEventListener("click", () => selecionarAba(botao.dataset.aba));
      });
      sincronizar(store.ler());
      window.addEventListener("storage", evento => {
        if (evento.key && evento.key !== Nas.STORAGE_KEY) return;
        const estado = store.ler();
        // Atualizações de preços também gravam no storage. Evite consultas recíprocas entre abas.
        if (estado.itens.length === ids.size && estado.itens.every(item => ids.has(item.id))) return;
        sincronizar(estado);
        render();
      });
    },
    aposConsulta(trechos) {
      if (!store) return;
      sincronizar(store.atualizarComTrechos(trechos));
      render();
    },
    abrirTrecho(trecho) {
      preencherPopup({ data: trecho.data_voo, trechos: [trecho] }, "lista");
    },
    botaoTrecho(trecho) {
      return vigia(Nas.itemDeTrecho(trecho), `${trecho.origem} ${trecho.destino} ${trecho.data_voo_label}`);
    },
    render,
  };
})();
