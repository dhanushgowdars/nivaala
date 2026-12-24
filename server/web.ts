import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express, { type RequestHandler } from 'express';

/** Sent with every response. The site loads nothing from other origins. */
export const secured: RequestHandler = (_req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), geolocation=(), payment=(), microphone=(self)'
  });
  if (process.env.RENDER) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
};

/** The built site, with one page for every address the browser app owns. API, MCP and health paths never reach it. */
export function site(folder = resolve('dist/web')) {
  const router = express.Router();
  if (!existsSync(resolve(folder, 'index.html'))) {
    // The API works without the site, so /health stays green. On the host this is a broken build and has to be seen.
    if (process.env.RENDER) console.error(JSON.stringify({ level: 'error', event: 'site_missing' }));
    return router;
  }
  // Vite puts a content hash in these names, so they can be kept for a year.
  router.use('/assets', express.static(resolve(folder, 'assets'), { immutable: true, maxAge: '1y', index: false, fallthrough: false }));
  router.use(express.static(folder, { index: false, maxAge: '1d' }));
  router.get(/^\/(?!(?:api|mcp|health|ready|assets)(?:\/|$)).*/, (req, res, next) => {
    if (!req.get('accept')?.includes('text/html') || /\.[a-z0-9]+$/i.test(req.path)) return next();
    res.set('Cache-Control', 'no-cache').sendFile(resolve(folder, 'index.html'));
  });
  return router;
}
