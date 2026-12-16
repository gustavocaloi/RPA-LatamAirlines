/* Regras de agrupamento, calendário e watchlist. Sem DOM. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NasAsas = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STORAGE_KEY = "nas-asas-da-tam.watchlist";
  const VERSAO = 1;

  function round2(valor) {
    return Math.round(Number(valor) * 100) / 100;
  }

  function idTrecho(trecho) {
    return `trecho:${trecho.origem}|${trecho.destino}|${trecho.data_voo}`;
  }

  function corredorSjpSao(trecho) {
    return (
      (trecho.origem === "SJP" && trecho.destino === "SAO") ||
      (trecho.origem === "SAO" && trecho.destino === "SJP")
    );
  }

  function serieGrupo(ida, volta) {
    const voltaPorCodigo = new Map((volta.serie || []).map((ponto) => [ponto.codigo_consulta, ponto]));
    const pontos = [];
    for (const ponto of ida.serie || []) {
      const outro = voltaPorCodigo.get(ponto.codigo_consulta);
      if (!outro) continue;
      pontos.push({
        codigo_consulta: ponto.codigo_consulta,
        processado_em: ponto.processado_em,
        menor_preco: round2(ponto.menor_preco + outro.menor_preco),
      });
    }
    return pontos;
  }

  function montarGrupo(codigo, ida, volta) {
    const serie = serieGrupo(ida, volta);
    const total = round2(ida.ultimo_preco + volta.ultimo_preco);
    const anterior = serie.length > 1 ? serie[serie.length - 2].menor_preco : null;
    return {
      id: `grupo:${[idTrecho(ida), idTrecho(volta)].sort().join("+")}`,
      tipo: "grupo",
      codigo_consulta: codigo,
      origem: ida.origem,
      destino: volta.destino,
      data_voo: ida.data_voo,
      data_volta: volta.data_voo,
      data_ida_label: ida.data_voo_label,
      data_volta_label: volta.data_voo_label,
      pernas: [ida, volta],
      total,
      ultimo_preco: total,
      variacao: anterior == null ? null : round2(total - anterior),
      precos: serie.map((ponto) => ponto.menor_preco),
      serie,
    };
  }

  function agruparTrechos(trechos) {
    const porCodigo = new Map();
    for (const trecho of trechos) {
      if (!trecho.codigo_consulta) continue;
      const lista = porCodigo.get(trecho.codigo_consulta) || [];
      lista.push(trecho);
      porCodigo.set(trecho.codigo_consulta, lista);
    }

    const usados = new Set();
    const grupos = [];
    for (const [codigo, pernas] of porCodigo) {
      const ida = pernas.find((perna) => perna.origem === "SJP" && perna.destino === "SAO");
      const volta = pernas.find((perna) => perna.origem === "SAO" && perna.destino === "SJP");
      if (!ida || !volta || !corredorSjpSao(ida) || !corredorSjpSao(volta)) continue;
      usados.add(ida);
      usados.add(volta);
      grupos.push(montarGrupo(codigo, ida, volta));
    }

    const avulsos = trechos
      .filter((trecho) => !usados.has(trecho))
      .map((trecho) => ({
        id: idTrecho(trecho),
        tipo: "trecho",
        codigo_consulta: trecho.codigo_consulta || null,
        origem: trecho.origem,
        destino: trecho.destino,
        data_voo: trecho.data_voo,
        data_volta: null,
        data_ida_label: trecho.data_voo_label,
        data_volta_label: null,
        pernas: [trecho],
        total: trecho.ultimo_preco,
        ultimo_preco: trecho.ultimo_preco,
        variacao: trecho.variacao,
        precos: trecho.precos || [],
        serie: trecho.serie || [],
      }));

    return [...grupos, ...avulsos];
  }

  function ordenarGrupos(grupos, chave) {
    const copia = [...grupos];
    copia.sort((a, b) => {
      if (chave === "data") return String(a.data_voo).localeCompare(String(b.data_voo));
      return a.total - b.total;
    });
    return copia;
  }

  function calendarioMes(trechos, ano, mes) {
    const diasNoMes = new Date(ano, mes, 0).getDate();
    const primeiro = new Date(ano, mes - 1, 1);
    const offset = (primeiro.getDay() + 6) % 7;
    const porDia = new Map();
    for (const trecho of trechos) {
      const partes = String(trecho.data_voo || "").split("-").map(Number);
      if (partes.length !== 3 || partes[0] !== ano || partes[1] !== mes) continue;
      const lista = porDia.get(partes[2]) || [];
      lista.push(trecho);
      porDia.set(partes[2], lista);
    }
    const dias = [];
    for (let dia = 1; dia <= diasNoMes; dia += 1) {
      const lista = porDia.get(dia) || [];
      const menor = lista.reduce((atual, trecho) => {
        if (!atual || trecho.ultimo_preco < atual.ultimo_preco) return trecho;
        return atual;
      }, null);
      const iso = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
      dias.push({
        data: iso,
        dia,
        trechos: lista,
        menor: menor ? menor.ultimo_preco : null,
        referencia: menor,
        semInformacao: lista.length === 0,
      });
    }
    const precos = dias.map((dia) => dia.menor).filter((valor) => valor != null);
    return {
      ano,
      mes,
      offset,
      dias,
      min: precos.length ? Math.min(...precos) : null,
      max: precos.length ? Math.max(...precos) : null,
    };
  }

  function intensidade(preco, min, max) {
    if (preco == null || min == null || max == null) return null;
    if (max === min) return 0;
    return (preco - min) / (max - min);
  }

  function variacaoPreco(original, atual) {
    if (original == null || atual == null || Number.isNaN(Number(original)) || Number.isNaN(Number(atual))) {
      return { absoluta: null, percentual: null };
    }
    const absoluta = round2(atual - original);
    const percentual = Number(original) === 0 ? null : round2((absoluta / Number(original)) * 100);
    return { absoluta, percentual };
  }

  function fonteVariacaoLista(item, trechos) {
    if (!item || typeof item.id !== "string") return null;
    const lista = Array.isArray(trechos) ? trechos : [];
    const indice = new Map(lista.map(trecho => [idTrecho(trecho), trecho]));
    if ((item.tipo === "grupo" || item.id.startsWith("grupo:")) && !item.pernas) {
      return agruparTrechos(lista).find(grupo => grupo.id === item.id);
    }
    return item.origem ? resolverMonitoramento(item, indice) : indice.get(item.id);
  }

  function variacaoDaLista(item, trechos) {
    return variacaoDaFonte(fonteVariacaoLista(item, trechos));
  }

  function variacaoDaFonte(fonte) {
    if (!fonte || fonte.variacao == null || !Number.isFinite(Number(fonte.variacao))) {
      return { absoluta: null, percentual: null };
    }
    const absoluta = round2(fonte.variacao);
    const atual = Number(fonte.ultimo_preco);
    if (!Number.isFinite(atual)) return { absoluta, percentual: null };
    const anterior = round2(atual - absoluta);
    const percentual = anterior === 0 ? null : round2((absoluta / anterior) * 100);
    return { absoluta, percentual };
  }

  function idMonitoramento(trecho, contexto = "lista") {
    const id = idTrecho(trecho);
    return contexto === "lista" ? id : `${contexto}:${id}`;
  }

  function resolverMonitoramento(item, indice) {
    if (item.tipo === "grupo") {
      const [ida, volta] = (item.pernas || []).map(perna => indice.get(idTrecho(perna)));
      return ida && volta ? montarGrupo(item.codigo_consulta, ida, volta) : null;
    }
    const trecho = indice.get(idTrecho(item));
    if (!trecho) return null;
    return item.contexto === "rotas" ? agruparTrechos([trecho])[0] : trecho;
  }

  function itemDeTrecho(trecho, contexto = "lista") {
    return {
      id: idMonitoramento(trecho, contexto),
      contexto,
      tipo: "trecho",
      origem: trecho.origem,
      destino: trecho.destino,
      data_voo: trecho.data_voo,
      data_volta: null,
      horarios: null,
      codigo_consulta: trecho.codigo_consulta || null,
      pernas: [
        {
          origem: trecho.origem,
          destino: trecho.destino,
          data_voo: trecho.data_voo,
        },
      ],
      preco: trecho.ultimo_preco,
      historicoInicial: (trecho.serie || []).map((ponto) => ({
        valor: ponto.menor_preco,
        em: ponto.processado_em,
        origem: trecho.origem,
        destino: trecho.destino,
        data_voo: trecho.data_voo,
      })),
    };
  }

  function itemDeGrupo(grupo) {
    return {
      id: grupo.id,
      contexto: "rotas",
      tipo: "grupo",
      origem: grupo.pernas[0].origem,
      destino: grupo.pernas[0].destino,
      data_voo: grupo.pernas[0].data_voo,
      data_volta: grupo.pernas[1].data_voo,
      horarios: null,
      codigo_consulta: grupo.codigo_consulta,
      pernas: grupo.pernas.map((perna) => ({
        origem: perna.origem,
        destino: perna.destino,
        data_voo: perna.data_voo,
      })),
      preco: grupo.total,
      historicoInicial: (grupo.serie || []).map((ponto) => ({
        valor: ponto.menor_preco,
        em: ponto.processado_em,
        origem: grupo.origem,
        destino: grupo.destino,
        data_voo: grupo.data_voo,
      })),
    };
  }

  function itemValido(item) {
    return Boolean(
      item &&
        typeof item.id === "string" &&
        item.origem &&
        item.destino &&
        item.data_voo &&
        typeof item.preco_original === "number" &&
        Array.isArray(item.historico)
    );
  }

  function normalizar(bruto) {
    if (!bruto || typeof bruto !== "object" || !Array.isArray(bruto.itens)) {
      return { version: VERSAO, itens: [] };
    }
    const vistos = new Set();
    const itens = [];
    for (const item of bruto.itens) {
      if (!itemValido(item) || vistos.has(item.id)) continue;
      vistos.add(item.id);
      const contexto = item.tipo === "grupo" ? "rotas" : item.contexto || "lista";
      itens.push({ ...item, contexto });
    }
    return { version: VERSAO, itens };
  }

  function criarArmazenamento(storage, agora) {
    const relogio = agora || (() => new Date().toISOString());

    function ler() {
      try {
        const bruto = storage.getItem(STORAGE_KEY);
        if (!bruto) return { version: VERSAO, itens: [] };
        return normalizar(JSON.parse(bruto));
      } catch (erro) {
        return { version: VERSAO, itens: [] };
      }
    }

    function gravar(estado) {
      storage.setItem(STORAGE_KEY, JSON.stringify({ version: VERSAO, itens: estado.itens }));
    }

    function tem(id) {
      return ler().itens.some((item) => item.id === id);
    }

    function alternar(entrada) {
      const estado = ler();
      const indice = estado.itens.findIndex((item) => item.id === entrada.id);
      if (indice >= 0) {
        estado.itens.splice(indice, 1);
        gravar(estado);
        return { acao: "removido", estado };
      }
      const momento = relogio();
      const historico = (entrada.historicoInicial || []).filter((ponto) => typeof ponto.valor === "number");
      if (!historico.length || historico[historico.length - 1].valor !== round2(entrada.preco)) {
        historico.push({
          valor: round2(entrada.preco),
          em: momento,
          origem: entrada.origem,
          destino: entrada.destino,
          data_voo: entrada.data_voo,
        });
      }
      estado.itens.push({
        id: entrada.id,
        contexto: entrada.contexto,
        tipo: entrada.tipo,
        origem: entrada.origem,
        destino: entrada.destino,
        data_voo: entrada.data_voo,
        data_volta: entrada.data_volta || null,
        horarios: null,
        codigo_consulta: entrada.codigo_consulta || null,
        pernas: entrada.pernas || [],
        preco_original: round2(entrada.preco),
        criado_em: momento,
        preco_alvo: null,
        ultimo_preco: round2(entrada.preco),
        atualizado_em: momento,
        historico,
      });
      gravar(estado);
      return { acao: "adicionado", estado };
    }

    function definirAlvo(id, valor) {
      const estado = ler();
      const item = estado.itens.find((atual) => atual.id === id);
      if (!item) return estado;
      if (valor == null || valor === "") item.preco_alvo = null;
      else item.preco_alvo = round2(valor);
      gravar(estado);
      return estado;
    }

    function remover(id) {
      const estado = ler();
      estado.itens = estado.itens.filter((item) => item.id !== id);
      gravar(estado);
      return estado;
    }

    function limpar() {
      const estado = { version: VERSAO, itens: [] };
      gravar(estado);
      return estado;
    }

    function precoCompativel(item, trechos) {
      if (item.tipo === "grupo") {
        const precos = (item.pernas || []).map((perna) => {
          const achado = trechos.find(
            (trecho) =>
              trecho.origem === perna.origem &&
              trecho.destino === perna.destino &&
              trecho.data_voo === perna.data_voo
          );
          return achado ? achado.ultimo_preco : null;
        });
        if (!precos.length || precos.some((preco) => preco == null)) return null;
        return round2(precos.reduce((total, preco) => total + preco, 0));
      }
      const achado = trechos.find(
        (trecho) =>
          trecho.origem === item.origem && trecho.destino === item.destino && trecho.data_voo === item.data_voo
      );
      return achado ? round2(achado.ultimo_preco) : null;
    }

    function atualizarComTrechos(trechos) {
      const estado = ler();
      const momento = relogio();
      for (const item of estado.itens) {
        const preco = precoCompativel(item, trechos);
        if (preco == null) continue;
        const ultimoHistorico = item.historico[item.historico.length - 1];
        if (!ultimoHistorico || ultimoHistorico.valor !== preco) {
          item.historico.push({
            valor: preco,
            em: momento,
            origem: item.origem,
            destino: item.destino,
            data_voo: item.data_voo,
          });
        }
        item.ultimo_preco = preco;
        item.atualizado_em = momento;
      }
      gravar(estado);
      return estado;
    }

    return { ler, gravar, tem, alternar, definirAlvo, remover, limpar, atualizarComTrechos, precoCompativel };
  }

  function ordenarMonitoramentos(itens, chave) {
    const copia = [...itens];
    copia.sort((a, b) => {
      if (chave === "queda") {
        const va = variacaoPreco(a.preco_original, a.ultimo_preco).percentual;
        const vb = variacaoPreco(b.preco_original, b.ultimo_preco).percentual;
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        return va - vb;
      }
      if (chave === "data") return String(a.data_voo).localeCompare(String(b.data_voo));
      return Number(a.ultimo_preco) - Number(b.ultimo_preco);
    });
    return copia;
  }

  function alvoAtingido(item) {
    return item.preco_alvo != null && item.ultimo_preco != null && item.ultimo_preco <= item.preco_alvo;
  }

  return {
    STORAGE_KEY,
    VERSAO,
    round2,
    idTrecho,
    idMonitoramento,
    resolverMonitoramento,
    agruparTrechos,
    ordenarGrupos,
    calendarioMes,
    intensidade,
    variacaoPreco,
    variacaoDaLista,
    variacaoDaFonte,
    itemDeTrecho,
    itemDeGrupo,
    normalizar,
    criarArmazenamento,
    ordenarMonitoramentos,
    alvoAtingido,
  };
});
