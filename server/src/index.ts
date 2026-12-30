import { createApp } from './app.js';
import { shouldAutoSyncStores, syncSingaporeStores } from './services/storeSync.js';

const { app, db, config, close } = createApp();

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(
    `SG Grocery Run & Macro Helper server listening on http://0.0.0.0:${config.port} (SQLite: ${config.sqliteDbPath})`
  );

  if (config.autoSyncStores && shouldAutoSyncStores(db)) {
    console.log('Syncing islandwide Singapore stores from OpenStreetMap Overpass & NEA in background...');
    void syncSingaporeStores(db, config)
      .then((summary) => {
        console.log(
          `Store sync complete: +${summary.overpass_imported} OSM, +${summary.nea_imported} NEA (total ${summary.total_stores} branches).`
        );
        if (summary.warnings.length > 0) {
          console.warn('Store sync warnings:', summary.warnings.join(' | '));
        }
      })
      .catch((err) => {
        console.warn('Background store sync failed:', err instanceof Error ? err.message : err);
      });
  }
});

const shutdown = () => {
  server.close(() => {
    close();
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
