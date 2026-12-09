export type Situacao = "excelente" | "bom" | "acima" | "evitar";

export interface Trecho {
  origem: string;
  destino: string;
  data_voo: string;
  data_voo_label?: string;
  codigo_consulta?: string;
  ultimo_preco: number;
  preco_anterior?: number | null;
  variacao?: number | null;
  minimo?: number;
  maximo?: number;
  consultas?: number;
  situacao: Situacao;
  preco_alvo_excelente?: number;
  preco_alvo_bom?: number;
  preco_alvo_evitar?: number;
  precos?: number[];
  serie?: Array<{ codigo_consulta: string; processado_em: string; menor_preco: number }>;
  observacoes?: Array<{
    codigo_consulta: string;
    processado_em: string;
    processado_em_label: string;
    menor_preco: number;
    variacao: number | null;
    situacao: Situacao;
  }>;
}

export interface HistoricoPayload {
  origens: string[];
  destinos: string[];
  data_min: string | null;
  data_max: string | null;
  arquivo?: string;
  linhas_csv?: number;
  tempo_ms?: number;
  ultima_analise?: string | null;
  resumo: {
    trechos: number;
    observacoes: number;
    menor_preco_atual: number | null;
    situacao_menor: Situacao | null;
    maior_queda: number | null;
  };
  trechos: Trecho[];
  erro?: string;
}

export interface ConsultaParams {
  origem?: string;
  destino?: string;
  data_de?: string;
  data_ate?: string;
  situacao?: string;
  historico?: boolean;
}