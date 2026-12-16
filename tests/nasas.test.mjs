import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Nas = require("../web/nasas.js");

function trecho(parcial) {
  return {
    origem: "SJP",
    destino: "SAO",
    data_voo: "2027-06-21",
    data_voo_label: "21/06/2027",
    codigo_consulta: "C1",
    ultimo_preco: 200,
    variacao: null,
    precos: [200],
    serie: [{ codigo_consulta: "C1", processado_em: "2026-12-01T10:00:00", menor_preco: 200 }],
    ...parcial,
  };
}

test("agrupa ida SJP-SAO e volta SAO-SJP da mesma consulta", () => {
  const ida = trecho({ ultimo_preco: 500, precos: [480, 500], serie: [
    { codigo_consulta: "C0", processado_em: "2026-11-01T10:00:00", menor_preco: 480 },
    { codigo_consulta: "C1", processado_em: "2026-12-01T10:00:00", menor_preco: 500 },
  ] });
  const volta = trecho({
    origem: "SAO",
    destino: "SJP",
    data_voo: "2027-06-25",
    data_voo_label: "25/06/2027",
    ultimo_preco: 700,
    precos: [690, 700],
    serie: [
      { codigo_consulta: "C0", processado_em: "2026-11-01T10:00:00", menor_preco: 690 },
      { codigo_consulta: "C1", processado_em: "2026-12-01T10:00:00", menor_preco: 700 },
    ],
  });
  const outro = trecho({ codigo_consulta: "C2", origem: "CWB", destino: "GRU", ultimo_preco: 300 });
  const grupos = Nas.agruparTrechos([ida, volta, outro]);
  const par = grupos.find((item) => item.tipo === "grupo");
  assert.equal(par.total, 1200);
  assert.deepEqual(par.precos, [1170, 1200]);
  assert.equal(grupos.filter((item) => item.tipo === "grupo").length, 1);
  assert.equal(grupos.filter((item) => item.tipo === "trecho").length, 1);
  assert.equal(grupos.some((item) => item.pernas.length === 1 && item.origem === "SJP" && item.destino === "SAO"), false);
});

test("nao soma pernas de consultas diferentes", () => {
  const ida = trecho({ codigo_consulta: "A", ultimo_preco: 100 });
  const volta = trecho({ origem: "SAO", destino: "SJP", data_voo: "2027-06-25", codigo_consulta: "B", ultimo_preco: 80 });
  const grupos = Nas.agruparTrechos([ida, volta]);
  assert.equal(grupos.every((item) => item.tipo === "trecho"), true);
  assert.equal(grupos.reduce((total, item) => total + item.total, 0), 180);
});

test("calendario usa somente dias com preco real", () => {
  const grade = Nas.calendarioMes([
    trecho({ data_voo: "2027-06-21", ultimo_preco: 210 }),
    trecho({ data_voo: "2027-06-21", origem: "SAO", destino: "SJP", ultimo_preco: 180 }),
  ], 2027, 6);
  const dia = grade.dias.find((item) => item.dia === 21);
  const vazio = grade.dias.find((item) => item.dia === 1);
  assert.equal(dia.menor, 180);
  assert.equal(dia.semInformacao, false);
  assert.equal(vazio.menor, null);
  assert.equal(vazio.semInformacao, true);
  assert.equal(grade.dias.length, 30);
});

test("watchlist persiste, nao duplica e calcula variacao", () => {
  const memoria = new Map();
  const storage = {
    getItem: (chave) => memoria.get(chave) ?? null,
    setItem: (chave, valor) => memoria.set(chave, valor),
  };
  let agora = "2026-12-08T12:00:00.000Z";
  const store = Nas.criarArmazenamento(storage, () => agora);
  const entrada = Nas.itemDeTrecho(trecho({ ultimo_preco: 850, serie: [
    { codigo_consulta: "C0", processado_em: "2026-12-01T10:00:00", menor_preco: 900 },
    { codigo_consulta: "C1", processado_em: "2026-12-08T10:00:00", menor_preco: 850 },
  ] }));
  assert.equal(store.alternar(entrada).acao, "adicionado");
  assert.equal(store.alternar(entrada).acao, "removido");
  store.alternar(entrada);
  const salvo = store.ler().itens[0];
  assert.equal(salvo.preco_original, 850);
  assert.equal(salvo.historico.length, 2);
  assert.equal(salvo.historico[0].valor, 900);

  agora = "2026-12-09T12:00:00.000Z";
  store.atualizarComTrechos([trecho({ ultimo_preco: 720 })]);
  const atualizado = store.ler().itens[0];
  assert.equal(atualizado.preco_original, 850);
  assert.equal(atualizado.ultimo_preco, 720);
  assert.equal(atualizado.historico.at(-1).valor, 720);
  const variacao = Nas.variacaoPreco(atualizado.preco_original, atualizado.ultimo_preco);
  assert.equal(variacao.absoluta, -130);
  assert.equal(variacao.percentual, -15.29);

  store.atualizarComTrechos([trecho({ ultimo_preco: 720 })]);
  assert.equal(store.ler().itens[0].historico.filter((ponto) => ponto.valor === 720).length, 1);

  store.definirAlvo(atualizado.id, 730);
  assert.equal(Nas.alvoAtingido(store.ler().itens[0]), true);
  store.definirAlvo(atualizado.id, null);
  assert.equal(store.ler().itens[0].preco_alvo, null);
});

test("storage invalido volta para lista vazia versionada", () => {
  const memoria = new Map([[Nas.STORAGE_KEY, "{nao-json"]]);
  const storage = {
    getItem: (chave) => memoria.get(chave) ?? null,
    setItem: (chave, valor) => memoria.set(chave, valor),
  };
  const store = Nas.criarArmazenamento(storage);
  assert.deepEqual(store.ler(), { version: 1, itens: [] });
  const legado = Nas.normalizar({ itens: [{ id: "x" }, { id: "trecho:SJP|SAO|2027-06-21", origem: "SJP", destino: "SAO", data_voo: "2027-06-21", preco_original: 10, historico: [] }] });
  assert.equal(legado.version, 1);
  assert.equal(legado.itens.length, 1);
});

test("variacao monitorada usa o delta da lista completa", () => {
  const ida = trecho({
    ultimo_preco: 500,
    variacao: -20,
    precos: [480, 500],
    serie: [
      { codigo_consulta: "C0", processado_em: "2026-11-01T10:00:00", menor_preco: 480 },
      { codigo_consulta: "C1", processado_em: "2026-12-01T10:00:00", menor_preco: 500 },
    ],
  });
  const volta = trecho({
    origem: "SAO",
    destino: "SJP",
    data_voo: "2027-06-25",
    data_voo_label: "25/06/2027",
    ultimo_preco: 700,
    variacao: 10,
    precos: [690, 700],
    serie: [
      { codigo_consulta: "C0", processado_em: "2026-11-01T10:00:00", menor_preco: 690 },
      { codigo_consulta: "C1", processado_em: "2026-12-01T10:00:00", menor_preco: 700 },
    ],
  });
  const itemIda = { id: Nas.idTrecho(ida), tipo: "trecho", preco_original: 999, ultimo_preco: 100 };

  const queda = Nas.variacaoDaLista(itemIda, [trecho({ ultimo_preco: 720, variacao: -80 })]);
  assert.equal(queda.absoluta, -80);
  assert.equal(queda.percentual, -10);

  const igual = Nas.variacaoDaLista(itemIda, [trecho({ ultimo_preco: 200, variacao: 0 })]);
  assert.equal(igual.absoluta, 0);
  assert.equal(igual.percentual, 0);

  const alta = Nas.variacaoDaLista(itemIda, [trecho({ ultimo_preco: 250, variacao: 50 })]);
  assert.equal(alta.absoluta, 50);
  assert.equal(alta.percentual, 25);

  const semAnterior = Nas.variacaoDaLista(itemIda, [trecho({ ultimo_preco: 40, variacao: 40 })]);
  assert.equal(semAnterior.absoluta, 40);
  assert.equal(semAnterior.percentual, null);

  const ausente = Nas.variacaoDaLista(itemIda, [trecho({ origem: "CWB", destino: "GRU", variacao: -30, ultimo_preco: 100 })]);
  assert.deepEqual(ausente, { absoluta: null, percentual: null });

  const semDelta = Nas.variacaoDaLista(itemIda, [trecho({ ultimo_preco: 200, variacao: null })]);
  assert.deepEqual(semDelta, { absoluta: null, percentual: null });

  const pernaAgrupada = Nas.variacaoDaLista(itemIda, [ida, volta]);
  assert.equal(pernaAgrupada.absoluta, -20);
  assert.equal(pernaAgrupada.percentual, -3.85);

  const grupo = Nas.agruparTrechos([ida, volta]).find((entrada) => entrada.tipo === "grupo");
  const rota = Nas.variacaoDaLista({ id: grupo.id, tipo: "grupo", preco_original: 50, ultimo_preco: 10 }, [ida, volta]);
  assert.equal(grupo.variacao, 30);
  assert.equal(rota.absoluta, 30);
  assert.equal(rota.percentual, 2.56);

  const rotaIncompleta = Nas.variacaoDaLista({ id: grupo.id, tipo: "grupo" }, [ida]);
  assert.deepEqual(rotaIncompleta, { absoluta: null, percentual: null });
});

test("ordenacao da watchlist por queda percentual", () => {
  const itens = [
    { preco_original: 100, ultimo_preco: 110, data_voo: "2027-01-01" },
    { preco_original: 200, ultimo_preco: 100, data_voo: "2027-02-01" },
  ];
  const ordenados = Nas.ordenarMonitoramentos(itens, "queda");
  assert.equal(ordenados[0].ultimo_preco, 100);
});

test("css mobile mantem o mini grafico de historico", () => {
  const html = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
  const inicio = html.lastIndexOf("@media (max-width: 1100px)");
  const seguinte = html.indexOf("@media", inicio + 10);
  const mobile = html.slice(inicio, seguinte === -1 ? undefined : seguinte);
  assert.match(mobile, /\.col-historico/);
  assert.doesNotMatch(mobile, /\.col-optional\s*\{\s*display:\s*none/);
  assert.match(mobile, /\.tarifas td\.col-historico \.spark/);
  assert.match(html, /Lista completa/);
  assert.match(html, /Rotas agrupadas/);
  assert.match(html, /Calendário/);
  assert.match(html, /Datas monitoradas/);
  assert.match(html, /data-aba="mcp"/);
  assert.match(html, /id="painel-mcp"/);
});

test("identidade estável por contexto, com deduplicação e leitura da versão anterior", () => {
  const voo = trecho();
  const entradas = ["lista", "rotas", "calendario"].map(contexto => Nas.itemDeTrecho(voo, contexto));
  assert.equal(new Set(entradas.map(item => item.id)).size, 3);
  const registros = entradas.map(item => ({ ...item, preco_original: item.preco, historico: item.historicoInicial }));
  delete registros[0].contexto;
  const { itens } = Nas.normalizar({ version: 1, itens: [...registros, ...registros] });
  assert.deepEqual(itens.map(item => item.contexto), ["lista", "rotas", "calendario"]);
  const atualizado = { ...voo, codigo_consulta: "C2", ultimo_preco: 123 };
  const indice = new Map([[Nas.idTrecho(atualizado), atualizado]]);
  for (const item of itens) assert.equal(item.id, Nas.idMonitoramento(atualizado, item.contexto));
  assert.equal(Nas.resolverMonitoramento(itens[0], indice), atualizado);
  assert.equal(Nas.resolverMonitoramento(itens[1], indice).pernas[0], atualizado);
  assert.equal(Nas.resolverMonitoramento(itens[2], indice), atualizado);
});

test("grupo legado mantém as duas pernas e recompõe a série com novas consultas", () => {
  const ida = trecho();
  const volta = trecho({ origem: "SAO", destino: "SJP", data_voo: "2027-06-25" });
  const entrada = Nas.itemDeGrupo(Nas.agruparTrechos([ida, volta])[0]);
  delete entrada.contexto;
  const [item] = Nas.normalizar({ itens: [{ ...entrada, preco_original: entrada.preco, historico: [] }] }).itens;
  assert.equal(item.contexto, "rotas");
  const indice = new Map();
  for (const perna of [ida, volta]) {
    const serie = [...perna.serie, { codigo_consulta: "C2", menor_preco: 150 }];
    indice.set(Nas.idTrecho(perna), { ...perna, codigo_consulta: "C2", serie, ultimo_preco: 150 });
  }
  const grupo = Nas.resolverMonitoramento(item, indice);
  assert.equal(grupo.id, item.id);
  assert.equal(grupo.total, 300);
  assert.equal(grupo.variacao, -100);
  assert.deepEqual(grupo.precos, [400, 300]);
  indice.delete(Nas.idTrecho(volta));
  assert.equal(Nas.resolverMonitoramento(item, indice), null);
});
