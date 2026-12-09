import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createNasMcpServer } from "./server-factory.js";

async function main() {
  const server = createNasMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Nas Asas da TAM MCP (stdio)");
}

main().catch((error) => {
  console.error("Erro fatal:", error);
  process.exit(1);
});