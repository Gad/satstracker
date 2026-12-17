import { createApp } from './app.mjs';

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';
const app = createApp();

app.listen(port, host, () => {
  console.log(`Orbital Command server listening on http://${host}:${port}`);
});
