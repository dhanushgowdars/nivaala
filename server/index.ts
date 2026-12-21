import { app } from './app.js';
import { readPort } from './config/env.js';

const port = readPort(process.env);
app.listen(port, (error?: Error) => {
  if (error) {
    console.error(`Could not listen on port ${port} (${(error as NodeJS.ErrnoException).code ?? 'unknown error'}).`);
    process.exitCode = 1;
    return;
  }
  console.log(`Nivaala listening on port ${port}`);
});
