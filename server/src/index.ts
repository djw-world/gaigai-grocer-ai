import { createApp } from './app.js';

const { app, config, close } = createApp();

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(
    `SG Grocery Run & Macro Helper server listening on http://0.0.0.0:${config.port} (SQLite: ${config.sqliteDbPath})`
  );
});

const shutdown = () => {
  server.close(() => {
    close();
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
