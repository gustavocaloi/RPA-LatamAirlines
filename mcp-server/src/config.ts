import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const publicBase = process.env.NASAS_PUBLIC_BASE_URL?.trim().replace(/\/$/, "");

/** URL base da API historico (sem query). */
export const NASAS_HISTORICO_URL =
  process.env.NASAS_HISTORICO_URL?.trim() ||
  (publicBase ? `${publicBase}/api/historico` : "http://127.0.0.1:8765/api/historico");

/** Se "1", lê resultado_voos.csv via Python em vez da HTTP API. */
export const NASAS_USE_CSV = process.env.NASAS_USE_CSV === "1";

export const NASAS_CSV_PATH =
  process.env.OUTPUT_CSV?.trim() || path.join(rootDir, "resultado_voos.csv");

export const REPO_ROOT = rootDir;

export const PYTHON = process.env.NASAS_PYTHON?.trim() || "python3";

export const MCP_HISTORICO_SCRIPT = path.join(rootDir, "scripts", "mcp_historico_json.py");