import { createApp } from './app.js';
import { initDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  console.log('Xendit key detected:', Boolean(process.env.XENDIT_SECRET_KEY));
  await initDatabase();
  const seedResult = seedDatabase({ force: false });
  if (seedResult.seeded) {
    console.log('Database initialized and auto-seeded:', seedResult.counts);
  }

  const app = createApp();
  app.listen(PORT, () => {
    console.log(`BoardTrack PSU server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
