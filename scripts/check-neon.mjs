// Test the compiled Express application against the configured Neon database.
// Do not print connection details, even on failure.
import { once } from 'node:events';
let server, database;
try {
  const url = new URL(process.env.DATABASE_URL || '');
  if (!url.hostname.endsWith('.neon.tech') || !url.hostname.includes('-pooler.') ||
      !['require', 'verify-full'].includes(url.searchParams.get('sslmode'))) {
    throw Error();
  }
  const { app } = await import('../dist/app.js');
  ({ database } = await import('../dist/db/client.js'));
  server = app.listen(0, '127.0.0.1');
  await once(server,'listening');
  for (const [route,expected] of [['health','ok'],['ready','ready']]) {
    const res = await fetch('http://127.0.0.1:'+server.address().port+'/'+route,{signal:AbortSignal.timeout(15000)});
    const state = (await res.json()).status;
    console.log('GET /'+route, res.status);
    if (res.status !== 200 || state !== expected) throw Error();
  }
  console.log('Neon readiness check passed.');
} catch {
  console.error('Check the build, pooled DATABASE_URL, Neon TLS settings and database connectivity.');
  process.exitCode = 1;
} finally {
  server?.close();
  await database?.close();
}
