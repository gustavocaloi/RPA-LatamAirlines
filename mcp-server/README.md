# Nas Asas da TAM — MCP Server

Servidor [Model Context Protocol](https://modelcontextprotocol.io) para consultar o histórico de tarifas da plataforma **Nas Asas da TAM** (mesmos dados da UI e de `GET /api/historico`).

## Ferramentas

| Tool | Descrição |
|------|-----------|
| `nasas_resumo_plataforma` | Aeroportos, intervalo de datas, última análise e totais |
| `nasas_consultar_trechos` | Lista filtrada de trechos com preço e situação |
| `nasas_detalhe_trecho` | Histórico completo de um trecho |
| `nasas_rotas_agrupadas` | Ida/volta SJP↔SAO por `codigo_consulta` |
| `nasas_calendario_mes` | Menor preço e situação por dia no mês |
| `nasas_melhores_oportunidades` | Trechos excelente/bom, menor preço primeiro |

## MCP público (HTTP)

Na produção, defina no container `historico`:

`NASAS_PUBLIC_BASE_URL=https://seu-dominio` (sem barra final)

A aba **MCP** da página e `GET /api/config` devolvem `mcp_url` (`{NASAS_PUBLIC_BASE_URL}/mcp`). Sem a variável, a UI usa a origem do navegador (`window.location.origin`).

O container sobe o Bun MCP em `127.0.0.1:9876` e o Python encaminha `/mcp` (`MCP_BACKEND`).

## Fonte de dados

- **HTTP MCP / produção:** `NASAS_USE_CSV=1` no processo Bun lê `OUTPUT_CSV` via `scripts/mcp_historico_json.py`.
- **Desenvolvimento stdio:** `NASAS_HISTORICO_URL` aponta para `http://127.0.0.1:8765/api/historico` ou use CSV local.

## Instalação

```bash
cd mcp-server
bun install
bun run start          # stdio (Cursor command)
bun run start:http     # HTTP em MCP_PORT (padrão 9876), path /mcp
```

## Cursor (`mcp.json`)

MCP público (recomendado): copie a URL da aba **MCP** (`NASAS_PUBLIC_BASE_URL` + `/mcp`):

```json
{
  "mcpServers": {
    "nas-asas-da-tam": {
      "url": "https://SEU_DOMINIO/mcp"
    }
  }
}
```

Desenvolvimento local (stdio):

```json
{
  "mcpServers": {
    "nas-asas-da-tam": {
      "command": "/Users/gustavocaloi/.bun/bin/bun",
      "args": ["/caminho/ao/repo/mcp-server/src/index.ts"],
      "env": {
        "NASAS_USE_CSV": "1",
        "OUTPUT_CSV": "/caminho/ao/repo/resultado_voos.csv"
      }
    }
  }
}
```

Para desenvolvimento offline com o CSV do clone:

```json
"env": {
  "NASAS_USE_CSV": "1",
  "OUTPUT_CSV": "/Users/gustavocaloi/Documents/dev/busca-aereo/resultado_voos.csv"
}
```

Reinicie o Cursor após alterar o MCP.

## Scripts auxiliares

```bash
python3 scripts/mcp_historico_json.py --origem SJP --destino SAO | head -c 500
```