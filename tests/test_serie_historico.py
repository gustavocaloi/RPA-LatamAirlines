import sys
import unittest
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from servir_historico import build_payload  # noqa: E402
from resumir_resultado import ResultRow  # noqa: E402


def linha(codigo, quando, origem, destino, data_voo, preco):
    return ResultRow(
        codigo_consulta=codigo,
        processed_at=datetime.strptime(quando, "%Y-%m-%d %H:%M:%S %z"),
        processed_at_raw=quando,
        origem=origem,
        destino=destino,
        data_voo=data_voo,
        menor_preco=preco,
        preco_alvo_excelente=230,
        preco_alvo_bom=260,
        preco_alvo_evitar=400,
    )


class SerieHistoricoTest(unittest.TestCase):
    def test_expoe_codigo_e_serie_real(self):
        rows = [
            linha("C0", "2026-11-01 10:00:00 -0300", "SJP", "SAO", "21/06/2027", 210),
            linha("C1", "2026-12-01 10:00:00 -0300", "SJP", "SAO", "21/06/2027", 200),
            linha("C1", "2026-12-01 10:00:00 -0300", "SAO", "SJP", "25/06/2027", 180),
        ]
        payload = build_payload(rows, origem="", destino="", data_de=None, data_ate=None)
        ida = next(item for item in payload["trechos"] if item["origem"] == "SJP")
        self.assertEqual(ida["codigo_consulta"], "C1")
        self.assertEqual([ponto["menor_preco"] for ponto in ida["serie"]], [210, 200])
        self.assertEqual(ida["precos"], [210, 200])
        self.assertEqual(len(payload["trechos"]), 2)


if __name__ == "__main__":
    unittest.main()
