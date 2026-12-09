import { spawnSync } from "node:child_process";
import {
  MCP_HISTORICO_SCRIPT,
  NASAS_CSV_PATH,
  NASAS_HISTORICO_URL,
  NASAS_USE_CSV,
  PYTHON,
  REPO_ROOT,
} from "./config.js";
import type { ConsultaParams, HistoricoPayload } from "./types.js";

function buildQuery(params: ConsultaParams): URLSearchParams {
  const qs = new URLSearchParams();
  if (params.origem) qs.set("origem", params.origem.toUpperCase());
  if (params.destino) qs.set("destino", params.destino.toUpperCase());
  if (params.data_de) qs.set("data_de", params.data_de);
  if (params.data_ate) qs.set("data_ate", params.data_ate);
  if (params.situacao) qs.set("situacao", params.situacao.toLowerCase());
  if (params.historico) qs.set("historico", "1");
  return qs;
}

async function carregarViaHttp(params: ConsultaParams): Promise<HistoricoPayload> {
  const qs = buildQuery(params);
  const url = qs.toString() ? `${NASAS_HISTORICO_URL}?${qs}` : NASAS_HISTORICO_URL;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  const body = (await res.json()) as HistoricoPayload;
  if (!res.ok) {
    throw new Error(body.erro || `HTTP ${res.status} ao consultar ${url}`);
  }
  if (body.erro) throw new Error(body.erro);
  return body;
}

function carregarViaCsv(params: ConsultaParams): HistoricoPayload {
  const args = [MCP_HISTORICO_SCRIPT, "--input", NASAS_CSV_PATH];
  if (params.origem) args.push("--origem", params.origem);
  if (params.destino) args.push("--destino", params.destino);
  if (params.data_de) args.push("--data-de", params.data_de);
  if (params.data_ate) args.push("--data-ate", params.data_ate);
  if (params.situacao) args.push("--situacao", params.situacao);
  if (params.historico) args.push("--historico");

  const proc = spawnSync(PYTHON, args, {
    cwd: REPO_ROOT,
    encoding: "utf-8",
    env: { ...process.env, OUTPUT_CSV: NASAS_CSV_PATH },
    maxBuffer: 64 * 1024 * 1024,
  });

  if (proc.error) throw proc.error;
  if (proc.status !== 0) {
    const msg = proc.stderr?.trim() || proc.stdout?.trim() || "Falha ao ler CSV.";
    try {
      const parsed = JSON.parse(msg) as { erro?: string };
      throw new Error(parsed.erro || msg);
    } catch {
      throw new Error(msg);
    }
  }

  return JSON.parse(proc.stdout) as HistoricoPayload;
}

export async function carregarHistorico(params: ConsultaParams = {}): Promise<HistoricoPayload> {
  if (NASAS_USE_CSV) return carregarViaCsv(params);
  return carregarViaHttp(params);
}

export function trechoResumido(trecho: HistoricoPayload["trechos"][0], incluirSerie: boolean) {
  const base = {
    origem: trecho.origem,
    destino: trecho.destino,
    data_voo: trecho.data_voo,
    data_voo_label: trecho.data_voo_label,
    codigo_consulta: trecho.codigo_consulta,
    ultimo_preco: trecho.ultimo_preco,
    variacao: trecho.variacao,
    situacao: trecho.situacao,
    minimo: trecho.minimo,
    maximo: trecho.maximo,
    consultas: trecho.consultas,
    preco_alvo_excelente: trecho.preco_alvo_excelente,
    preco_alvo_bom: trecho.preco_alvo_bom,
    preco_alvo_evitar: trecho.preco_alvo_evitar,
  };
  if (incluirSerie) {
    return { ...base, serie: trecho.serie, observacoes: trecho.observacoes };
  }
  return base;
}