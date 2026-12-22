import { Router } from 'express';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  const revision = process.env.RENDER_GIT_COMMIT;
  if (revision && /^[a-f0-9]{40}$/.test(revision)) res.set('X-Release-Commit', revision);
  res.status(200).json({ status: 'ok' });
});
