#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";

async function main(): Promise<void> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}

main().catch((e: unknown) => {
  // stdout carries the protocol; diagnostics go to stderr
  console.error(`certadomain-mcp: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
