import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOG_DIR = path.resolve(__dirname, '../../logs');
const AUDIT_LOG_PATH = path.join(LOG_DIR, 'audit.log');

/**
 * Application EventEmitter demonstrating Node.js events and callback-based fs APIs.
 */
class AuditEmitter extends EventEmitter {}

export const auditEvents = new AuditEmitter();

function ensureLogDirectory() {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

// Listener callback attached to EventEmitter
auditEvents.on('audit', (entry) => {
  try {
    ensureLogDirectory();
    const line = `${new Date().toISOString()} [${entry.type}] ${entry.message}\n`;
    // Node.js callback API: non-blocking file append
    fs.appendFile(AUDIT_LOG_PATH, line, 'utf8', (err) => {
      if (err && process.env.NODE_ENV !== 'test') {
        console.error('Failed to write audit log:', err.message);
      }
    });
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Audit logger setup error:', err.message);
    }
  }
});

/**
 * Emits an audit event for bookings, rent payments, or user logins.
 * @param {string} type
 * @param {string} message
 */
export function logAuditEvent(type, message) {
  auditEvents.emit('audit', { type, message });
}

/**
 * Reads recent audit log lines using Node.js callback-based fs.readFile API
 * wrapped in a Promise.
 * @param {number} [limit=30]
 * @returns {Promise<string[]>}
 */
export function readRecentAuditLogs(limit = 30) {
  return new Promise((resolve) => {
    fs.readFile(AUDIT_LOG_PATH, 'utf8', (err, data) => {
      if (err) {
        return resolve([]);
      }
      const lines = data
        .trim()
        .split('\n')
        .filter(Boolean);
      resolve(lines.slice(-limit).reverse());
    });
  });
}
