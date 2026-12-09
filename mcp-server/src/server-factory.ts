import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerNasAsasTools } from "./tools.js";

export function createNasMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: "nas-asas-da-tam",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  registerNasAsasTools(server);
  return server;
}