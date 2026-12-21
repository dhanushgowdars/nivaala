import { database } from './db/client.js';
import { readiness } from './routes/ready.js';
import express from 'express';
import { healthRouter } from './routes/health.js';
import { handleError, notFound } from './middleware/errors.js';

export const app = express();
app.disable('x-powered-by');
app.use(healthRouter);
app.get('/ready', readiness(database?.check));
app.use(notFound);
app.use(handleError);
