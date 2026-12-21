import express from 'express';
import { healthRouter } from './routes/health.js';
import { handleError, notFound } from './middleware/errors.js';

export const app = express();
app.disable('x-powered-by');
app.use(healthRouter);
app.use(notFound);
app.use(handleError);
