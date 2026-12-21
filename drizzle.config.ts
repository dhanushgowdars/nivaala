import { defineConfig } from 'drizzle-kit';

const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
if (url) {
  const endpoint = URL.parse(url);
  if (!endpoint?.hostname || !['postgres:', 'postgresql:'].includes(endpoint.protocol)) {
    throw new Error('Invalid migration database URL');
  }
  if (endpoint.hostname.includes('-pooler.')) throw new Error('Use a direct migration endpoint');
}
export default defineConfig({
  dialect: 'postgresql',
  schema: './server/db/schema.ts',
  out: './db/migrations',
  ...(url ? { dbCredentials: { url } } : {})
});
