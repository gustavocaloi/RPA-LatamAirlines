/* Abas, calendário, rotas agrupadas e watchlist. Reutiliza o spark da lista. */
(function () {
  const Nas = window.NasAsas;
  if (!Nas) return;

  const MESES = [
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
  ];

  let deps = null;
  let store = null;
  let aba = "lista";
  let mesCursor = null;
  let diaAberto = null;
  let grupoAberto = null;
  let ordemRotas = "preco";
  let ordemWatch = "preco";

  function dinheiro(valor) {
    return deps.formatMoney(valor);
  }

  function dataLabel(iso) {
    return deps.formatIsoDate(iso);
  }

  function feedback(texto) {
    const alvo = document.querySelector("#feedback");
    if (!alvo) return;
    alvo.hidden = !texto;
    alvo.textContent = texto || "";
    if (texto) window.setTimeout(() => {
      if (alvo.textContent === texto) alvo.hidden = true;
    }, 2200);
  }

  function atualizarContador() {
    const contador = document.querySelector("#watch-count");
    if (contador) contador.textContent = String(store.ler().itens.length);
  }

  function vigia(entrada, rotulo) {
    const botao = document.createElement("button");
    const ativo = store.tem(entrada.id);
    botao.type = "button";
    botao.className = `vigia${ativo ? " ativo" : ""}`;
    botao.setAttribute("aria-pressed", ativo ? "true" : "false");
    botao.setAttribute("aria-label", `${ativo ? "Remover monitoramento" : "Monitorar"} ${rotulo}`);
    botao.title = ativo ? "Remover da lista" : "Monitorar";
    botao.textContent = ativo ? "★" : "☆";
    botao.addEventListener("click", (evento) => {
      evento.stopPropagation();
      const resultado = store.alternar(entrada);
      feedback(resultado.acao === "adicionado" ? "Adicionado ao monitoramento." : "Monitoramento removido.");
      atualizarContador();
      render();
      if (typeof deps.repintarLista === "function") deps.repintarLista();
    });
    return botao;
  }

  function selecionarAba(proxima) {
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
    select.innerHTML = '<option value="preco">menor preço</option><option value="data">data da ida</option>';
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
      const card = document.createElement("article");
      card.className = "card";
      const topo = document.createElement("div");
      topo.className = "card-topo";
      const titulo = document.createElement("div");
      if (grupo.tipo === "grupo") {
        titulo.innerHTML = `<strong>SJP ↔ SAO</strong><span>${dataLabel(grupo.data_voo)} a ${dataLabel(grupo.data_volta)}</span>`;
      } else {
        titulo.innerHTML = `<strong>${grupo.origem} → ${grupo.destino}</strong><span>${dataLabel(grupo.data_voo)}</span>`;
      }
      const acoes = document.createElement("div");
      acoes.className = "card-acoes";
      acoes.append(
        vigia(grupo.tipo === "grupo" ? Nas.itemDeGrupo(grupo) : Nas.itemDeTrecho(grupo.pernas[0]), grupo.origem)
      );
      topo.append(titulo, acoes);

      const preco = document.createElement("p");
      preco.className = "card-preco";
      preco.textContent = grupo.tipo === "grupo" ? `Total ${dinheiro(grupo.total)}` : dinheiro(grupo.total);

      const spark = document.createElement("div");
      spark.className = "card-spark";
      spark.append(deps.criarSpark(grupo.precos || []));

      card.append(topo, preco, spark);
      if (grupo.tipo === "grupo") {
        const detalhe = document.createElement("div");
        detalhe.className = "card-detalhe";
        detalhe.hidden = grupoAberto !== grupo.id;
        for (const perna of grupo.pernas) {
          const linha = document.createElement("p");
          linha.textContent = `${perna.origem} → ${perna.destino} · ${perna.data_voo_label} · ${dinheiro(perna.ultimo_preco)}`;
          detalhe.append(linha);
        }
        const botao = document.createElement("button");
        botao.type = "button";
        botao.className = "ghost";
        botao.textContent = detalhe.hidden ? "Ver composição" : "Ocultar composição";
        botao.addEventListener("click", () => {
          grupoAberto = grupoAberto === grupo.id ? null : grupo.id;
          renderRotas();
        });
        card.append(botao, detalhe);
      }
      lista.append(card);
    }
    painel.append(lista);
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
      if (diaAberto === dia.data) celula.classList.add("aberto");
      const monitorado = dia.trechos.some((trecho) => store.tem(Nas.idTrecho(trecho)));
      if (monitorado) celula.classList.add("monitorado");
      const nivel = Nas.intensidade(dia.menor, grade.min, grade.max);
      if (nivel != null) celula.style.setProperty("--nivel", String(nivel));
      celula.innerHTML = `<span class="cal-num">${dia.dia}</span><span class="cal-preco">${
        dia.menor == null ? "sem informação" : dinheiro(dia.menor)
      }</span>`;
      celula.addEventListener("click", () => {
        diaAberto = diaAberto === dia.data ? null : dia.data;
        renderCalendario();
      });
      grelha.append(celula);
    }
    painel.append(grelha);

    const aberto = grade.dias.find((dia) => dia.data === diaAberto);
    if (!aberto) return;
    const detalhe = document.createElement("div");
    detalhe.className = "cal-detalhe";
    if (!aberto.trechos.length) {
      detalhe.append(vazio("Sem informação de preço nesta data."));
    } else {
      const estrela = document.createElement("div");
      estrela.className = "card-acoes";
      if (aberto.referencia) {
        estrela.append(vigia(Nas.itemDeTrecho(aberto.referencia), dataLabel(aberto.data)));
      }
      detalhe.append(estrela);
      for (const trecho of aberto.trechos) {
        const linha = document.createElement("p");
        linha.textContent = `${trecho.origem} → ${trecho.destino} · ${dinheiro(trecho.ultimo_preco)}`;
        detalhe.append(linha, deps.criarSpark(trecho.precos || []));
      }
    }
    painel.append(detalhe);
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
      '<option value="preco">menor preço atual</option>',
      '<option value="queda">maior redução percentual</option>',
      '<option value="data">proximidade da data</option>',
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
      atualizarContador();
      render();
      if (typeof deps.repintarLista === "function") deps.repintarLista();
    });
    barra.append(rotulo, limpar);
    painel.append(barra);

    if (!estado.itens.length) {
      painel.append(vazio("Nenhuma data monitorada ainda. Use a estrela em uma passagem, rota ou dia."));
      return;
    }

    const lista = document.createElement("div");
    lista.className = "cards";
    for (const item of Nas.ordenarMonitoramentos(estado.itens, ordemWatch)) {
      const variacao = Nas.variacaoPreco(item.preco_original, item.ultimo_preco);
      const card = document.createElement("article");
      card.className = `card${Nas.alvoAtingido(item) ? " oportunidade" : ""}`;
      const titulo = document.createElement("div");
      const rota = item.tipo === "grupo"
        ? `SJP ↔ SAO · ${dataLabel(item.data_voo)} a ${dataLabel(item.data_volta)}`
        : `${item.origem} → ${item.destino} · ${dataLabel(item.data_voo)}`;
      titulo.innerHTML = `<strong>${rota}</strong>`;
      const classe = variacao.absoluta == null ? "" : variacao.absoluta < 0 ? "delta-down" : variacao.absoluta > 0 ? "delta-up" : "delta-flat";
      const textoVar = variacao.absoluta == null
        ? "Sem atualização compatível"
        : `${variacao.absoluta > 0 ? "+" : variacao.absoluta < 0 ? "−" : ""}${dinheiro(Math.abs(variacao.absoluta))} (${
            variacao.percentual == null ? "—" : `${variacao.percentual > 0 ? "+" : ""}${variacao.percentual.toLocaleString("pt-BR")}%`
          })`;
      const resumo = document.createElement("p");
      resumo.innerHTML = `Monitorado ${dinheiro(item.preco_original)} · atual <strong>${dinheiro(item.ultimo_preco)}</strong> · <span class="${classe}">${textoVar}</span>`;
      const quando = document.createElement("p");
      quando.className = "meta";
      quando.textContent = `Atualizado em ${new Date(item.atualizado_em).toLocaleString("pt-BR")}`;
      const spark = document.createElement("div");
      spark.className = "card-spark";
      spark.append(deps.criarSpark((item.historico || []).map((ponto) => ponto.valor)));

      const alvo = document.createElement("label");
      alvo.className = "alvo";
      alvo.append("Preço-alvo ");
      const campo = document.createElement("input");
      campo.type = "number";
      campo.min = "0";
      campo.step = "0.01";
      campo.value = item.preco_alvo == null ? "" : String(item.preco_alvo);
      campo.addEventListener("change", () => {
        store.definirAlvo(item.id, campo.value === "" ? null : Number(campo.value));
        feedback("Preço-alvo atualizado.");
        renderWatch();
      });
      alvo.append(campo);
      if (Nas.alvoAtingido(item)) {
        const aviso = document.createElement("p");
        aviso.className = "oportunidade-texto";
        const economia = Nas.round2(item.preco_alvo - item.ultimo_preco);
        aviso.textContent = `Preço-alvo atingido: ${dinheiro(item.ultimo_preco)}. Economia de ${dinheiro(Math.max(economia, 0))}.`;
        card.append(aviso);
      }
      const remover = document.createElement("button");
      remover.type = "button";
      remover.className = "ghost";
      remover.textContent = "Remover";
      remover.addEventListener("click", () => {
        store.remover(item.id);
        feedback("Monitoramento removido.");
        atualizarContador();
        render();
        if (typeof deps.repintarLista === "function") deps.repintarLista();
      });
      card.append(titulo, resumo, quando, spark, alvo, remover);
      lista.append(card);
    }
    painel.append(lista);
  }

  function render() {
    atualizarContador();
    if (aba === "rotas") renderRotas();
    if (aba === "calendario") renderCalendario();
    if (aba === "watch") renderWatch();
  }

  window.NasAsasUI = {
    iniciar(opcoes) {
      deps = opcoes;
      store = Nas.criarArmazenamento(window.localStorage);
      document.querySelectorAll("[data-aba]").forEach((botao) => {
        botao.addEventListener("click", () => selecionarAba(botao.dataset.aba));
      });
      atualizarContador();
    },
    aposConsulta(trechos) {
      if (!store) return;
      store.atualizarComTrechos(trechos);
      atualizarContador();
      render();
    },
    botaoTrecho(trecho) {
      return vigia(Nas.itemDeTrecho(trecho), `${trecho.origem} ${trecho.destino} ${trecho.data_voo_label}`);
    },
    render,
  };
})();
