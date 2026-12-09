import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createRequire } from "node:module";
import { z } from "zod";
import { REPO_ROOT } from "./config.js";
import { carregarHistorico, trechoResumido } from "./historico.js";
import type { Trecho } from "./types.js";

const require = createRequire(import.meta.url);
// Mesma lógica da UI (agrupamento SJP↔SAO, calendário).
const Nas = require(`${REPO_ROOT}/web/nasas.js`) as {
  agruparTrechos: (trechos: Trecho[]) => unknown[];
  ordenarGrupos: (grupos: unknown[], chave: string) => unknown[];
  calendarioMes: (trechos: Trecho[], ano: number, mes: number) => unknown;
  idTrecho: (trecho: Trecho) => string;
};

const filtroComum = {
  origem: z
    .string()
    .max(8)
    .optional()
    .describe("Código IATA origem (ex.: SJP). Vazio = todas."),
  destino: z
    .string()
    .max(8)
    .optional()
    .describe("Código IATA destino (ex.: SAO). Vazio = todas."),
  data_de: z.string().optional().describe("Data inicial do voo (AAAA-MM-DD)."),
  data_ate: z.string().optional().describe("Data final do voo (AAAA-MM-DD)."),
  situacao: z
    .string()
    .optional()
    .describe("Filtro: excelente,bom,acima,evitar (várias separadas por vírgula)."),
};

function jsonText(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function toolError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: "text" as const, text: `Erro: ${message}` }],
    isError: true as const,
  };
}

export function registerNasAsasTools(server: McpServer) {
  server.tool(
    "nasas_resumo_plataforma",
    "Metadados do histórico Nas Asas da TAM: aeroportos, intervalo de datas, última análise e totais (sem listar cada trecho).",
    { ...filtroComum },
    async (params) => {
      try {
        const payload = await carregarHistorico({
          origem: params.origem,
          destino: params.destino,
          data_de: params.data_de,
          data_ate: params.data_ate,
          situacao: params.situacao,
        });
        return jsonText({
          origens: payload.origens,
          destinos: payload.destinos,
          data_min: payload.data_min,
          data_max: payload.data_max,
          arquivo: payload.arquivo,
          linhas_csv: payload.linhas_csv,
          ultima_analise: payload.ultima_analise,
          tempo_ms: payload.tempo_ms,
          resumo: payload.resumo,
          situacoes: {
            excelente: "Preço até o alvo excelente",
            bom: "Preço até o alvo bom",
            acima: "Entre bom e evitar",
            evitar: "Acima do alvo evitar",
          },
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.tool(
    "nasas_consultar_trechos",
    "Lista trechos com último preço, variação recente, situação e faixas-alvo. Não inventa preços: dados vêm do CSV/API da plataforma.",
    {
      ...filtroComum,
      limite: z
        .number()
        .int()
        .min(1)
        .max(200)
        .optional()
        .describe("Máximo de trechos no retorno (padrão 40)."),
      incluir_serie: z
        .boolean()
        .optional()
        .describe("Incluir série temporal e observações (respostas maiores)."),
    },
    async (params) => {
      try {
        const incluirSerie = params.incluir_serie === true;
        const limite = params.limite ?? 40;
        const payload = await carregarHistorico({
          origem: params.origem,
          destino: params.destino,
          data_de: params.data_de,
          data_ate: params.data_ate,
          situacao: params.situacao,
          historico: incluirSerie,
        });
        const trechos = payload.trechos.slice(0, limite).map((t) => trechoResumido(t, incluirSerie));
        return jsonText({
          resumo: payload.resumo,
          total_filtrado: payload.trechos.length,
          retornados: trechos.length,
          ultima_analise: payload.ultima_analise,
          trechos,
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.tool(
    "nasas_detalhe_trecho",
    "Histórico de consultas de um trecho (origem, destino, data do voo): evolução de preço, variações e situação em cada observação.",
    {
      origem: z.string().min(2).max(8).describe("Código IATA origem."),
      destino: z.string().min(2).max(8).describe("Código IATA destino."),
      data_voo: z.string().describe("Data do voo AAAA-MM-DD."),
    },
    async (params) => {
      try {
        const payload = await carregarHistorico({
          origem: params.origem,
          destino: params.destino,
          data_de: params.data_voo,
          data_ate: params.data_voo,
          historico: true,
        });
        const alvo = payload.trechos.find(
          (t) =>
            t.origem === params.origem.toUpperCase() &&
            t.destino === params.destino.toUpperCase() &&
            t.data_voo === params.data_voo,
        );
        if (!alvo) {
          return jsonText({
            encontrado: false,
            mensagem: "Nenhum trecho compatível no histórico com esses filtros.",
          });
        }
        return jsonText({ encontrado: true, trecho: alvo });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.tool(
    "nasas_rotas_agrupadas",
    "Pares ida SJP→SAO e volta SAO→SJP da mesma codigo_consulta, com total observado (soma real das pernas). Pernas não pareadas ficam avulsas.",
    {
      ...filtroComum,
      ordenar_por: z
        .enum(["data", "preco"])
        .optional()
        .describe("Ordenação: data da ida ou menor preço total (padrão data)."),
      limite: z.number().int().min(1).max(100).optional(),
    },
    async (params) => {
      try {
        const payload = await carregarHistorico({
          origem: params.origem,
          destino: params.destino,
          data_de: params.data_de,
          data_ate: params.data_ate,
          situacao: params.situacao,
        });
        const grupos = Nas.ordenarGrupos(
          Nas.agruparTrechos(payload.trechos),
          params.ordenar_por === "preco" ? "total" : "data",
        );
        const limite = params.limite ?? 30;
        const rotas = grupos.slice(0, limite).map((entrada: Record<string, unknown>) => ({
          id: entrada.id,
          tipo: entrada.tipo,
          codigo_consulta: entrada.codigo_consulta,
          data_ida: entrada.data_voo,
          data_volta: entrada.data_volta,
          total: entrada.total,
          ultimo_preco: entrada.ultimo_preco,
          variacao: entrada.variacao,
          pernas: Array.isArray(entrada.pernas)
            ? (entrada.pernas as Trecho[]).map((p) => ({
                origem: p.origem,
                destino: p.destino,
                data_voo: p.data_voo,
                ultimo_preco: p.ultimo_preco,
                situacao: p.situacao,
                variacao: p.variacao,
              }))
            : [],
        }));
        return jsonText({
          total: grupos.length,
          retornados: rotas.length,
          rotas,
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.tool(
    "nasas_calendario_mes",
    "Calendário mensal: menor preço real por dia e situação do trecho de referência (mesma lógica da aba Calendário na web).",
    {
      ano: z.number().int().min(2020).max(2035),
      mes: z.number().int().min(1).max(12),
      ...filtroComum,
    },
    async (params) => {
      try {
        const payload = await carregarHistorico({
          origem: params.origem,
          destino: params.destino,
          data_de: params.data_de,
          data_ate: params.data_ate,
          situacao: params.situacao,
        });
        const cal = Nas.calendarioMes(payload.trechos, params.ano, params.mes) as {
          ano: number;
          mes: number;
          offset: number;
          min: number | null;
          max: number | null;
          dias: Array<{
            data: string;
            dia: number;
            menor: number | null;
            semInformacao: boolean;
            trechos: Trecho[];
            referencia?: Trecho | null;
          }>;
        };
        const dias = cal.dias.map((d) => ({
          data: d.data,
          dia: d.dia,
          menor_preco: d.menor,
          sem_informacao: d.semInformacao,
          situacao: d.referencia?.situacao ?? null,
          trechos_no_dia: d.trechos?.length ?? 0,
        }));
        return jsonText({
          ano: cal.ano,
          mes: cal.mes,
          inicio_semana_segunda: cal.offset,
          menor_do_mes: cal.min,
          maior_do_mes: cal.max,
          dias,
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );

  server.tool(
    "nasas_melhores_oportunidades",
    "Trechos com situação excelente ou bom, ordenados pelo menor preço atual.",
    {
      ...filtroComum,
      limite: z.number().int().min(1).max(50).optional(),
    },
    async (params) => {
      try {
        const situacao = params.situacao || "excelente,bom";
        const payload = await carregarHistorico({
          origem: params.origem,
          destino: params.destino,
          data_de: params.data_de,
          data_ate: params.data_ate,
          situacao,
        });
        const ordenados = [...payload.trechos].sort((a, b) => a.ultimo_preco - b.ultimo_preco);
        const limite = params.limite ?? 20;
        return jsonText({
          resumo: payload.resumo,
          ultima_analise: payload.ultima_analise,
          oportunidades: ordenados.slice(0, limite).map((t) => trechoResumido(t, false)),
        });
      } catch (e) {
        return toolError(e);
      }
    },
  );
}