import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { accounts } from '../auth/service.js';

export type ToolResult = { ok: boolean, data: Record<string, any>, reference?: string };
export type Commerce = { tools: Tool[], call(name: string, args?: Record<string, unknown>): Promise<ToolResult> };

/** Runs one turn against our own /mcp as an existing user, through the official client. */
export async function withCommerce<T>(db: NodePgDatabase, userId: string, endpoint: string,
                                      run: (commerce: Commerce) => Promise<T>) {
  const { token, revoke } = await accounts(db).delegate(userId);
  const client = new Client({ name: 'nivaala-genie', version: '0.0.1' });
  const options = { timeout: 10_000 };
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { authorization: 'Bearer ' + token } }
    }), options);
    const { tools } = await client.listTools(undefined, options);
    return await run({
      tools,
      async call(name, args = {}) {
        const result = await client.callTool({ name, arguments: args }, undefined, options);
        // The reference leaves the result here, so nothing downstream can show, store or log it by accident.
        const { confirmation_id, ...data } = (result.structuredContent ?? {}) as Record<string, any>;
        return { ok: !result.isError, data, reference: confirmation_id };
      }
    });
  } finally {
    await client.close().catch(() => {});
    // Expires in two minutes even if this fails.
    await revoke().catch(() => console.error('Could not revoke an internal MCP credential'));
  }
}
