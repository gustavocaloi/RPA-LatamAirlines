"""Sobe uma pagina local que consulta resultado_voos.csv a cada busca."""

from __future__ import annotations

import argparse
import csv
import http.client
import json
import os
import sys
import time
from collections import defaultdict
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from resumir_resultado import ResultRow, load_rows, parse_flight_date


ROOT_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT_DIR / "web"
PAGE_PATH = WEB_DIR / "index.html"
DEFAULT_CSV = Path(os.getenv("OUTPUT_CSV", ROOT_DIR / "resultado_voos.csv"))
STATIC_FILES = {
    "/favicon.ico": ("favicon.png", "image/png"),
    "/favicon.png": ("favicon.png", "image/png"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
    "/apple-touch-icon.png": ("apple-touch-icon.png", "image/png"),
    "/nasas.js": ("nasas.js", "text/javascript; charset=utf-8"),
    "/nasas-ui.js": ("nasas-ui.js", "text/javascript; charset=utf-8"),
}


def primeiro(params: dict[str, list[str]], chave: str) -> str:
    valores = params.get(chave) or [""]
    return valores[0] if valores else ""


def codigo_aeroporto(value: str) -> str:
    codigo = value.strip().upper()
    if not codigo:
        return ""
    if len(codigo) > 8 or not codigo.isalnum():
        raise ValueError("Origem e destino devem ser códigos de aeroporto.")
    return codigo


def parse_query_date(value: str, campo: str) -> date | None:
    texto = value.strip()
    if not texto:
        return None
    try:
        return datetime.strptime(texto, "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValueError(f"{campo} inválida. Use o formato AAAA-MM-DD.") from exc


SITUACOES_VALIDAS = ("excelente", "bom", "acima", "evitar")


def classificar(preco: float, excelente: float, bom: float, evitar: float) -> str:
    if preco <= excelente:
        return "excelente"
    if preco <= bom:
        return "bom"
    if preco > evitar:
        return "evitar"
    return "acima"


def parse_situacoes(params: dict[str, list[str]]) -> set[str] | None:
    """Retorna o conjunto filtrado, ou None quando todas devem ser aceitas."""
    valores: list[str] = []
    for bruto in params.get("situacao") or []:
        for parte in bruto.split(","):
            codigo = parte.strip().lower()
            if codigo:
                valores.append(codigo)

    if not valores:
        return None

    invalidas = sorted({valor for valor in valores if valor not in SITUACOES_VALIDAS})
    if invalidas:
        raise ValueError(
            "Situação inválida: "
            + ", ".join(invalidas)
            + ". Use excelente, bom, acima ou evitar."
        )

    selecionadas = set(valores)
    if selecionadas == set(SITUACOES_VALIDAS):
        return None
    return selecionadas


def dinheiro(valor: float) -> float:
    return round(valor, 2)


def ler_csv(path: Path) -> list[ResultRow]:
    if not path.is_file():
        raise FileNotFoundError(f"Arquivo {path.name} não encontrado.")
    try:
        return load_rows(path)
    except (KeyError, ValueError, csv.Error) as exc:
        raise RuntimeError(f"Não foi possível ler {path.name}: {exc}") from exc


def serializar_trecho(
    origem: str,
    destino: str,
    data_voo: str,
    serie: list[ResultRow],
    *,
    incluir_observacoes: bool,
) -> dict[str, Any]:
    ordenada = sorted(serie, key=lambda item: (item.processed_at, item.codigo_consulta))
    observacoes: list[dict[str, Any]] = []
    anterior: ResultRow | None = None
    for item in ordenada:
        variacao = None if anterior is None else dinheiro(item.menor_preco - anterior.menor_preco)
        observacoes.append(
            {
                "codigo_consulta": item.codigo_consulta,
                "processado_em": item.processed_at.isoformat(),
                "processado_em_label": item.processed_at.strftime("%d/%m/%Y %H:%M"),
                "menor_preco": dinheiro(item.menor_preco),
                "variacao": variacao,
                "situacao": classificar(
                    item.menor_preco,
                    item.preco_alvo_excelente,
                    item.preco_alvo_bom,
                    item.preco_alvo_evitar,
                ),
            }
        )
        anterior = item

    ultimo = ordenada[-1]
    minimo = min(ordenada, key=lambda item: (item.menor_preco, item.processed_at))
    maximo = max(ordenada, key=lambda item: (item.menor_preco, item.processed_at))
    variacao_recente = observacoes[-1]["variacao"]
    serie = [
        {
            "codigo_consulta": item["codigo_consulta"],
            "processado_em": item["processado_em"],
            "menor_preco": item["menor_preco"],
        }
        for item in observacoes
    ]
    trecho = {
        "origem": origem,
        "destino": destino,
        "data_voo": parse_flight_date(data_voo).date().isoformat(),
        "data_voo_label": data_voo,
        "codigo_consulta": ultimo.codigo_consulta,
        "ultimo_preco": dinheiro(ultimo.menor_preco),
        "preco_anterior": None if len(ordenada) < 2 else dinheiro(ordenada[-2].menor_preco),
        "variacao": variacao_recente,
        "minimo": dinheiro(minimo.menor_preco),
        "minimo_em": minimo.processed_at.strftime("%d/%m/%Y %H:%M"),
        "maximo": dinheiro(maximo.menor_preco),
        "maximo_em": maximo.processed_at.strftime("%d/%m/%Y %H:%M"),
        "consultas": len(ordenada),
        "situacao": classificar(
            ultimo.menor_preco,
            ultimo.preco_alvo_excelente,
            ultimo.preco_alvo_bom,
            ultimo.preco_alvo_evitar,
        ),
        "preco_alvo_excelente": dinheiro(ultimo.preco_alvo_excelente),
        "preco_alvo_bom": dinheiro(ultimo.preco_alvo_bom),
        "preco_alvo_evitar": dinheiro(ultimo.preco_alvo_evitar),
        "precos": [item["menor_preco"] for item in observacoes],
        "serie": serie,
    }
    if incluir_observacoes:
        trecho["observacoes"] = observacoes
    return trecho


def build_payload(
    rows: list[ResultRow],
    *,
    origem: str,
    destino: str,
    data_de: date | None,
    data_ate: date | None,
    situacoes: set[str] | None = None,
    incluir_observacoes: bool = False,
) -> dict[str, Any]:
    datas = [parse_flight_date(row.data_voo).date() for row in rows]
    hoje = date.today()
    # Sem filtro de data: esconde voos ja passados. Com filtro, respeita o intervalo pedido.
    ocultar_passados = data_de is None and data_ate is None
    grupos: dict[tuple[str, str, str], list[ResultRow]] = defaultdict(list)
    for row in rows:
        data_voo = parse_flight_date(row.data_voo).date()
        if origem and row.origem != origem:
            continue
        if destino and row.destino != destino:
            continue
        if ocultar_passados and data_voo < hoje:
            continue
        if data_de and data_voo < data_de:
            continue
        if data_ate and data_voo > data_ate:
            continue
        grupos[(row.origem, row.destino, row.data_voo)].append(row)

    trechos = [
        serializar_trecho(
            chave[0],
            chave[1],
            chave[2],
            serie,
            incluir_observacoes=incluir_observacoes,
        )
        for chave, serie in grupos.items()
    ]
    if situacoes is not None:
        trechos = [item for item in trechos if item["situacao"] in situacoes]
    trechos.sort(key=lambda item: (item["data_voo"], item["origem"], item["destino"]))

    quedas = [item["variacao"] for item in trechos if item["variacao"] is not None and item["variacao"] < 0]
    menor = min(trechos, key=lambda item: item["ultimo_preco"]) if trechos else None
    return {
        "origens": sorted({row.origem for row in rows}),
        "destinos": sorted({row.destino for row in rows}),
        "data_min": min(datas).isoformat() if datas else None,
        "data_max": max(datas).isoformat() if datas else None,
        "resumo": {
            "trechos": len(trechos),
            "observacoes": sum(item["consultas"] for item in trechos),
            "menor_preco_atual": None if menor is None else menor["ultimo_preco"],
            "situacao_menor": None if menor is None else menor["situacao"],
            "maior_queda": min(quedas) if quedas else None,
        },
        "trechos": trechos,
    }


def montar_resposta(csv_path: Path, params: dict[str, list[str]]) -> dict[str, Any]:
    inicio = time.perf_counter()
    origem = codigo_aeroporto(primeiro(params, "origem"))
    destino = codigo_aeroporto(primeiro(params, "destino"))
    data_de = parse_query_date(primeiro(params, "data_de"), "Data inicial")
    data_ate = parse_query_date(primeiro(params, "data_ate"), "Data final")
    situacoes = parse_situacoes(params)
    if data_de and data_ate and data_de > data_ate:
        raise ValueError("A data inicial é posterior à data final.")

    rows = ler_csv(csv_path)
    payload = build_payload(
        rows,
        origem=origem,
        destino=destino,
        data_de=data_de,
        data_ate=data_ate,
        situacoes=situacoes,
        incluir_observacoes=primeiro(params, "historico") == "1",
    )
    payload["arquivo"] = csv_path.name
    payload["linhas_csv"] = len(rows)
    payload["tempo_ms"] = round((time.perf_counter() - inicio) * 1000, 1)
    if rows:
        payload["ultima_analise"] = max(row.processed_at for row in rows).strftime("%d/%m/%Y %H:%M")
    else:
        payload["ultima_analise"] = None
    return payload


def normalizar_base_publica(valor: str) -> str:
    return valor.strip().rstrip("/")


def montar_config_publica() -> dict[str, Any]:
    base = normalizar_base_publica(os.getenv("NASAS_PUBLIC_BASE_URL", ""))
    if not base:
        return {"public_base_url": None, "mcp_url": None, "historico_url": None}
    return {
        "public_base_url": base,
        "mcp_url": f"{base}/mcp",
        "historico_url": f"{base}/api/historico",
    }


def destino_mcp_backend() -> tuple[str, int] | None:
    """Host/porta do Bun MCP HTTP interno (proxy em /mcp). Vazio desliga o encaminhamento."""
    bruto = os.getenv("MCP_BACKEND", "http://127.0.0.1:9876").strip()
    if not bruto:
        return None
    parsed = urlparse(bruto)
    if not parsed.hostname:
        return None
    porta = parsed.port or (443 if parsed.scheme == "https" else 80)
    return parsed.hostname, porta


class HistoryHandler(BaseHTTPRequestHandler):
    csv_path = DEFAULT_CSV
    page_path = PAGE_PATH
    web_dir = WEB_DIR

    def _encaminhar_mcp(self, metodo: str) -> bool:
        parsed = urlparse(self.path)
        if parsed.path != "/mcp":
            return False
        destino = destino_mcp_backend()
        if destino is None:
            self._json({"erro": "MCP não configurado neste ambiente."}, 503)
            return True
        host, porta = destino
        caminho = parsed.path + (f"?{parsed.query}" if parsed.query else "")
        tamanho = int(self.headers.get("Content-Length") or 0)
        corpo = self.rfile.read(tamanho) if tamanho else None
        ignorar = {"host", "connection", "transfer-encoding", "content-length"}
        cabecalhos = {chave: valor for chave, valor in self.headers.items() if chave.lower() not in ignorar}
        conexao = http.client.HTTPConnection(host, porta, timeout=120)
        try:
            conexao.request(metodo, caminho, body=corpo, headers=cabecalhos)
            resposta = conexao.getresponse()
            dados = resposta.read()
            self.send_response(resposta.status)
            tem_tamanho = False
            for chave, valor in resposta.getheaders():
                chave_baixa = chave.lower()
                if chave_baixa in ("transfer-encoding", "connection"):
                    continue
                if chave_baixa == "content-length":
                    tem_tamanho = True
                self.send_header(chave, valor)
            if not tem_tamanho:
                self.send_header("Content-Length", str(len(dados)))
            self.end_headers()
            try:
                self.wfile.write(dados)
            except BrokenPipeError:
                pass
        except OSError as exc:
            self._json({"erro": f"MCP indisponível: {exc}"}, 502)
        finally:
            conexao.close()
        return True

    def do_GET(self) -> None:
        if self._encaminhar_mcp("GET"):
            return
        parsed = urlparse(self.path)
        try:
            if parsed.path in ("/", "/index.html"):
                self._arquivo(self.page_path, "text/html; charset=utf-8")
                return
            static = STATIC_FILES.get(parsed.path)
            if static is not None:
                nome, content_type = static
                self._arquivo(self.web_dir / nome, content_type)
                return
            if parsed.path == "/api/config":
                self._json(montar_config_publica())
                return
            if parsed.path == "/api/historico":
                payload = montar_resposta(self.csv_path, parse_qs(parsed.query))
                self._json(payload)
                return
            self._json({"erro": "Não encontrado."}, 404)
        except FileNotFoundError as exc:
            self._json({"erro": str(exc)}, 404)
        except ValueError as exc:
            self._json({"erro": str(exc)}, 400)
        except (RuntimeError, OSError, csv.Error, KeyError, TypeError, MemoryError) as exc:
            self._json({"erro": str(exc)}, 500)
        except Exception as exc:  # noqa: BLE001 - API deve responder JSON, nunca HTML padrao
            self._json({"erro": f"Erro interno ao consultar o histórico: {exc}"}, 500)

    def do_POST(self) -> None:
        if self._encaminhar_mcp("POST"):
            return
        self._json({"erro": "Não encontrado."}, 404)

    def do_DELETE(self) -> None:
        if self._encaminhar_mcp("DELETE"):
            return
        self._json({"erro": "Não encontrado."}, 404)

    def _arquivo(self, path: Path, content_type: str) -> None:
        if not path.is_file():
            self._json({"erro": f"{path.name} não encontrado."}, 500)
            return
        body = path.read_bytes()
        self._bytes(body, content_type)

    def _json(self, payload: dict[str, Any], status: int = 200) -> None:
        self._bytes(json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8", status)

    def _bytes(self, body: bytes, content_type: str, status: int = 200) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(body)
        except BrokenPipeError:
            return

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("%s - %s\n" % (self.log_date_time_string(), fmt % args))


class Servidor(ThreadingHTTPServer):
    allow_reuse_address = True


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Abre uma pagina local para consultar o historico de resultado_voos.csv."
    )
    parser.add_argument("--host", default="127.0.0.1", help="Endereco local. Padrao: 127.0.0.1")
    parser.add_argument("--port", type=int, default=8765, help="Porta. Padrao: 8765")
    parser.add_argument("--input", type=Path, default=DEFAULT_CSV, help="CSV de historico. Padrao: resultado_voos.csv")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    HistoryHandler.csv_path = args.input
    try:
        server = Servidor((args.host, args.port), HistoryHandler)
    except OSError as exc:
        print(f"Não foi possível abrir {args.host}:{args.port}: {exc}", file=sys.stderr)
        return 1

    url = f"http://{args.host}:{args.port}"
    print(f"Histórico de voos: {url}")
    print(f"Lendo {args.input.resolve()} a cada consulta")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor encerrado.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
