import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import authRoutes from './routes/authRoutes.js';
import billRoutes from './routes/billRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import geoRoutes from './routes/geoRoutes.js';
import houseRoutes from './routes/houseRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import reportRoutes from './routes/reportRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const DOCS_DIR = path.resolve(__dirname, '../docs');

export function createApp() {
  const app = express();

  // Security headers (CSP customized/disabled so Leaflet OSM tiles & Google Fonts render cleanly)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      // Helmet defaults to "no-referrer", which makes OSM tile servers reject map tiles.
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );
  app.use(cors());
  app.use(requestLogger);

  // Built-in JSON body parser capturing rawBody for HMAC webhook signature verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  // Static frontend assets
  app.use(express.static(PUBLIC_DIR));

  // Dedicated documentation & comparison pages
  app.get('/architecture', (_req, res) => {
    res.sendFile(path.join(DOCS_DIR, 'architecture.html'));
  });
  app.get('/compare', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'compare.html'));
  });

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'boardtrack-psu', timestamp: new Date().toISOString() });
  });

  // RESTful API routes
  app.use('/api/auth', authRoutes);
  app.use('/api', houseRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/bills', billRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api', geoRoutes);

  // 404 for unknown API endpoints
  app.use('/api', notFoundHandler);

  // Centralized JSON error handler
  app.use(errorHandler);

  return app;
}