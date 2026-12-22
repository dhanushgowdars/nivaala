import { z } from 'zod';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema, ToolSchema, type Tool } from '@modelcontextprotocol/sdk/types.js';
import { accounts } from '../auth/service.js';
import { discoveryFilters, restaurantId } from '../commerce/input.js';
import { catalogue } from '../commerce/search.js';
import { cart, mutation } from '../commerce/cart.js';
import { orderService } from '../orders/service.js';
import { cartResult, confirmation, menuResult, orderResult, placementResult, previewResult,
  refusal, searchResult } from './schemas.js';

const empty = z.strictObject({});
const orderId = z.strictObject({ order_id: z.uuid() });
const read = { readOnlyHint: true };
const write = { readOnlyHint: false, destructiveHint: true, idempotentHint: false };

function schema(value: z.ZodType, io: 'input' | 'output'): Tool['inputSchema'] {
  // MCP requires an object at the root, including for unions of strict objects.
  return ToolSchema.shape.inputSchema.parse({ ...z.toJSONSchema(value, { io, target: 'draft-7' }), type: 'object' });
}

function result(data: Record<string, unknown>, isError = false) {
  return { structuredContent: data, content: [{ type: 'text' as const, text: JSON.stringify(data) }], isError };
}

function tool<I extends z.ZodType>(
  name: string, description: string, annotations: Tool['annotations'],
  input: I, output: z.ZodType<Record<string, unknown>>, execute: (args: z.output<I>) => Promise<unknown>
) {
  const definition: Tool = {
    name, description, annotations: { ...annotations, openWorldHint: false },
    inputSchema: schema(input, 'input'),
    outputSchema: schema(z.union([output, refusal]), 'output')
  };
  return {
    definition,
    async call(args: unknown) {
      const parsed = input.safeParse(args ?? {});
      if (!parsed.success) return result({ code: 'invalid_input', error: 'Invalid tool arguments' }, true);
      try {
        const data = JSON.parse(JSON.stringify(await execute(parsed.data)));
        return data.error ? result(refusal.parse(data), true) : result(output.parse(data));
      } catch {
        return result({ code: 'unavailable', error: 'Unable to complete tool request' }, true);
      }
    }
  };
}

export function commerceServer(db: NodePgDatabase, owner: string) {
  const orders = orderService(db, owner);
  const discover = async () => catalogue(db, await accounts(db).read(owner));
  const tools = [
    tool('search_restaurants', 'Find open restaurants with a matching dish under the stored profile restrictions. Alternatives are non-actionable.',
      read, discoveryFilters, searchResult, async q => ({
        ...await (await discover()).search_restaurants(q), offset: q.offset, limit: q.limit
      })),
    tool('get_menu', 'Read a restaurant menu filtered by the stored profile, with availability and dish IDs.',
      read, discoveryFilters.safeExtend({ restaurant_id: restaurantId }), menuResult, async ({ restaurant_id, ...q }) => {
        const menu = await (await discover()).get_menu(restaurant_id, q);
        if (!menu) return { code: 'not_found', error: 'Restaurant not found' };
        return { ...menu, offset: q.offset, limit: q.limit, restaurant: {
          id: menu.restaurant.id, name: menu.restaurant.name, city: menu.restaurant.city,
          cuisine: menu.restaurant.cuisine, rating: menu.restaurant.rating, is_open: menu.restaurant.is_open
        } };
      }),
    tool('add_to_cart', 'Edit the basket. Add increments by quantity (default one), set replaces quantity, swap replaces a line atomically, and remove or clear deletes items. Read the cart before retrying an uncertain add.',
      write, mutation, cartResult, input => cart(db, owner, input)),
    tool('view_cart', 'Read the current basket, spending limit, conflicts and revision.',
      read, empty, cartResult, () => cart(db, owner)),
    tool('preview_order', 'Validate the current basket and issue a new expiring confirmation reference. Supersedes any previous preview without placing an order.',
      write, empty, previewResult, orders.preview_order),
    tool('place_order', 'Submit a confirmation reference after explicit approval. Above INR 2,000, separately approve the second reference before submitting it. Replaying final placement recovers the same order.',
      { ...write, idempotentHint: true }, z.strictObject({ confirmation_id: confirmation }), placementResult,
      ({ confirmation_id }) => orders.place_order(confirmation_id)),
    tool('track_order', 'Read your simulated order and its current lifecycle, ETA and cancellation eligibility.',
      read, orderId, orderResult, ({ order_id }) => orders.track_order(order_id)),
    tool('cancel_order', 'Cancel your simulated order before preparation. Repeat cancellation returns the same cancelled order.',
      { ...write, idempotentHint: true }, orderId, orderResult, ({ order_id }) => orders.cancel_order(order_id))
  ];
  const server = new Server({ name: 'nivaala', version: '0.0.1' }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: tools.map(tool => tool.definition) }));
  server.setRequestHandler(CallToolRequestSchema, req => {
    const tool = tools.find(tool => tool.definition.name === req.params.name);
    return tool ? tool.call(req.params.arguments) : result({ code: 'unknown_tool', error: 'Unknown tool' }, true);
  });
  return server;
}
