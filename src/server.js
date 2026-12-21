import { createApp } from './app.js';
import { initDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';

try {
  // Load .env automatically for `npm start` as well as `npm run dev`
  process.loadEnvFile?.();
} catch {
  // No local .env file (e.g. cloud hosting env vars)
}

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  console.log('Xendit key detected:', Boolean(process.env.XENDIT_SECRET_KEY));
  console.log(
    'Email provider:',
    process.env.RESEND_API_KEY ? 'Resend' : process.env.BREVO_API_KEY ? 'Brevo' : 'Sandbox Outbox'
  );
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
