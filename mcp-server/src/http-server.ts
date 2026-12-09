import { randomUUID } from "node:crypto";
import express from "express";
import type { Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { createNasMcpServer } from "./server-factory.js";

type SessionEntry = {
  transport: StreamableHTTPServerTransport;
  server: McpServer;
};

const sessions = new Map<string, SessionEntry>();

function forgetSession(sessionId: string) {
  sessions.delete(sessionId);
}

async function closeAll() {
  for (const [id, entry] of sessions) {
    try {
      await entry.transport.close();
    } catch {
      /* ignore */
    }
    sessions.delete(id);
  }
}

async function main() {
  const app = express();
  app.use(express.json({ limit: "4mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "nas-asas-da-tam-mcp", sessions: sessions.size });
  });

  const handleMcp = async (req: Request, res: Response) => {
    const sessionIdHeader = req.headers["mcp-session-id"];
    const sessionId = typeof sessionIdHeader === "string" ? sessionIdHeader : undefined;

    let transport: StreamableHTTPServerTransport | undefined;
    if (sessionId) {
      transport = sessions.get(sessionId)?.transport;
      if (!transport) {
        res.status(404).json({
          jsonrpc: "2.0",
          error: { code: -32001, message: "Session not found" },
          id: null,
        });
        return;
      }
    }

    const body = req.body;
    if (!transport && !sessionId && body !== undefined && isInitializeRequest(body)) {
      const server = createNasMcpServer();
      const newTransport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          sessions.set(sid, { transport: newTransport, server });
        },
      });

      newTransport.onclose = () => {
        const sid = newTransport.sessionId;
        if (sid) forgetSession(sid);
      };

      await server.connect(newTransport);
      transport = newTransport;
    }

    if (!transport) {
      res.status(400).json({
        jsonrpc: "2.0",
        error: { code: -32000, message: "Bad Request: No valid session ID provided" },
        id: null,
      });
      return;
    }

    await transport.handleRequest(req, res, body);
  };

  app.post("/mcp", handleMcp);
  app.get("/mcp", handleMcp);
  app.delete("/mcp", handleMcp);

  const port = Number(process.env.MCP_PORT || "9876");
  const host = process.env.MCP_HOST || "127.0.0.1";

  app.listen(port, host, () => {
    console.error(`Nas Asas da TAM MCP HTTP em http://${host}:${port}/mcp`);
  });

  const shutdown = async () => {
    await closeAll();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error("Erro fatal HTTP MCP:", error);
  process.exit(1);
});