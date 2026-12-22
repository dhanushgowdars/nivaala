import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ListToolsResultSchema, type Tool } from '@modelcontextprotocol/sdk/types.js';
import { accounts } from '../auth/service.js';
import { report } from '../log.js';

export type ToolResult = { ok: boolean, data: Record<string, any>, reference?: string };
export type Commerce = { tools: Tool[], call(name: string, args?: Record<string, unknown>): Promise<ToolResult> };

// The endpoint is this same process, so its tool list cannot change between turns. client.listTools would also
// compile a validator for every output schema each turn, which takes seconds on a small host. The server
// already validates each result before sending it.
let published: Tool[] | undefined;
// The client opens a GET stream after connecting. Our endpoint has none and answers 405, so skip the request.
const request: typeof fetch = (url, init) => init?.method === 'GET'
  ? Promise.resolve(new Response(null, { status: 405 })) : fetch(url, init);

/** Runs one turn against our own /mcp as an existing user, through the official client. */
export async function withCommerce<T>(db: NodePgDatabase, userId: string, endpoint: string, requestId: string | undefined,
                                      run: (commerce: Commerce) => Promise<T>) {
  const { token, revoke } = await accounts(db).delegate(userId);
  const client = new Client({ name: 'nivaala-genie', version: '0.0.1' });
  const options = { timeout: 10_000 };
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), {
      fetch: request, requestInit: { headers: { authorization: 'Bearer ' + token, ...(requestId ? { 'x-request-id': requestId } : {}) } }
    }), options);
    const tools = published ??= (await client.request({ method: 'tools/list' }, ListToolsResultSchema, options)).tools;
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
    await revoke().catch(error => report('credential_not_revoked', error, { id: requestId }));
  }
}
