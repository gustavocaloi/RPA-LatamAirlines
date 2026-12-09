#!/usr/bin/env python3
"""Emite JSON de /api/historico lendo resultado_voos.csv (sem subir HTTP)."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from servir_historico import DEFAULT_CSV, montar_resposta  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Consulta historico de voos e imprime JSON.")
    parser.add_argument("--input", type=Path, default=DEFAULT_CSV, help="CSV de historico.")
    parser.add_argument("--origem", default="", help="Codigo IATA origem.")
    parser.add_argument("--destino", default="", help="Codigo IATA destino.")
    parser.add_argument("--data-de", dest="data_de", default="", help="AAAA-MM-DD.")
    parser.add_argument("--data-ate", dest="data_ate", default="", help="AAAA-MM-DD.")
    parser.add_argument(
        "--situacao",
        default="",
        help="excelente,bom,acima,evitar (virgula). Vazio = todas.",
    )
    parser.add_argument(
        "--historico",
        action="store_true",
        help="Inclui observacoes completas por trecho.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    csv_path = Path(os.getenv("OUTPUT_CSV", args.input))
    params: dict[str, list[str]] = {}
    if args.origem:
        params["origem"] = [args.origem]
    if args.destino:
        params["destino"] = [args.destino]
    if args.data_de:
        params["data_de"] = [args.data_de]
    if args.data_ate:
        params["data_ate"] = [args.data_ate]
    if args.situacao:
        params["situacao"] = [args.situacao]
    if args.historico:
        params["historico"] = ["1"]

    try:
        payload = montar_resposta(csv_path, params)
    except (ValueError, FileNotFoundError, RuntimeError) as exc:
        print(json.dumps({"erro": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1

    print(json.dumps(payload, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())