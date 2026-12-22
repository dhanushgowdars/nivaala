import { cartRoutes } from './routes/cart.js';
import { catalogueRoutes } from './routes/catalogue.js';
import { accountRoutes } from './routes/accounts.js';
import { database } from './db/client.js';
import { readiness } from './routes/ready.js';
import express from 'express';
import { healthRouter } from './routes/health.js';
import { handleError, notFound } from './middleware/errors.js';

export const app = express();
app.disable('x-powered-by');
app.use(healthRouter);
app.get('/ready', readiness(database?.check));
app.use('/api', accountRoutes(database?.db));
app.use('/api', catalogueRoutes(database?.db));
app.use('/api/cart', cartRoutes(database?.db));
app.use(notFound);
app.use(handleError);
