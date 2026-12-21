import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/boardtrack.sqlite');

let SQL = null;
let dbInstance = null;
let activeDbPath = DEFAULT_DB_PATH;
let inTransaction = false;

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('tenant', 'landlord')),
  phone TEXT NOT NULL,
  campus TEXT NOT NULL DEFAULT 'PSU Lingayen',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS boarding_houses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  landlord_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  barangay TEXT NOT NULL,
  city TEXT NOT NULL,
  nearest_campus TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  distance_km REAL NOT NULL DEFAULT 0.5,
  walk_minutes INTEGER NOT NULL DEFAULT 8,
  amenities_json TEXT NOT NULL DEFAULT '[]',
  house_rules TEXT NOT NULL DEFAULT '',
  gender_policy TEXT NOT NULL CHECK (gender_policy IN ('Co-ed', 'Ladies Only', 'Gentlemen Only')),
  curfew TEXT NOT NULL DEFAULT '10:00 PM',
  image_url TEXT NOT NULL DEFAULT '/images/houses/house-1.svg',
  is_verified INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (landlord_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  boarding_house_id INTEGER NOT NULL,
  room_number TEXT NOT NULL,
  room_type TEXT NOT NULL CHECK (room_type IN ('Solo', 'Twin', 'Quad', 'Bedspace')),
  monthly_rent REAL NOT NULL,
  utilities_fee REAL NOT NULL DEFAULT 350,
  capacity INTEGER NOT NULL,
  occupied_beds INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'maintenance')),
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (boarding_house_id) REFERENCES boarding_houses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  room_id INTEGER NOT NULL,
  boarding_house_id INTEGER NOT NULL,
  move_in_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'active', 'ended', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tenant_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (boarding_house_id) REFERENCES boarding_houses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rent_bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL,
  tenant_id INTEGER NOT NULL,
  boarding_house_id INTEGER NOT NULL,
  room_id INTEGER NOT NULL,
  billing_month TEXT NOT NULL,
  due_date TEXT NOT NULL,
  base_rent REAL NOT NULL,
  utilities_fee REAL NOT NULL DEFAULT 0,
  penalty REAL NOT NULL DEFAULT 0,
  amount_paid REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'overdue', 'paid')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (boarding_house_id) REFERENCES boarding_houses(id) ON DELETE CASCADE,
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_id INTEGER NOT NULL,
  tenant_id INTEGER NOT NULL,
  receipt_no TEXT UNIQUE,
  amount REAL NOT NULL,
  method TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'manual',
  external_id TEXT,
  checkout_url TEXT,
  channel TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'cancelled')),
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (bill_id) REFERENCES rent_bills(id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  boarding_house_id INTEGER NOT NULL,
  sender_id INTEGER NOT NULL,
  receiver_id INTEGER NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (boarding_house_id) REFERENCES boarding_houses(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS email_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'sandbox',
  status TEXT NOT NULL DEFAULT 'sent',
  external_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

async function ensureSqlEngine() {
  if (!SQL) {
    SQL = await initSqlJs();
  }
  return SQL;
}

/**
 * Initializes (or re-initializes) the SQLite database.
 * @param {string} [customPath] - Optional file path or ':memory:' for tests.
 * @returns {Promise<object>}
 */
export async function initDatabase(customPath) {
  const engine = await ensureSqlEngine();
  activeDbPath = customPath || process.env.DB_PATH || DEFAULT_DB_PATH;

  if (activeDbPath !== ':memory:' && fs.existsSync(activeDbPath)) {
    const fileBuffer = fs.readFileSync(activeDbPath);
    dbInstance = new engine.Database(fileBuffer);
  } else {
    dbInstance = new engine.Database();
  }

  dbInstance.run(SCHEMA_SQL);
  // Safe migration for existing SQLite files created before image_url was added
  const cols = queryAll('PRAGMA table_info(boarding_houses)');
  if (!cols.some((c) => c.name === 'image_url')) {
    dbInstance.run("ALTER TABLE boarding_houses ADD COLUMN image_url TEXT NOT NULL DEFAULT '/images/houses/house-1.svg'");
  }
  persistDatabase();
  return dbInstance;
}

/**
 * Returns the initialized database instance, throwing if not initialized.
 */
export function getDb() {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return dbInstance;
}

/**
 * Writes the in-memory SQLite buffer to disk unless running in ':memory:' mode.
 */
export function persistDatabase() {
  if (!dbInstance || activeDbPath === ':memory:') return;
  const dir = path.dirname(activeDbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const binary = dbInstance.export();
  fs.writeFileSync(activeDbPath, Buffer.from(binary));
}

/**
 * Executes a SELECT query and returns all rows as plain JS objects.
 * @param {string} sql
 * @param {Array} [params=[]]
 * @returns {Array<object>}
 */
export function queryAll(sql, params = []) {
  const db = getDb();
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

/**
 * Executes a SELECT query and returns the first matching row or null.
 * @param {string} sql
 * @param {Array} [params=[]]
 * @returns {object|null}
 */
export function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Executes an INSERT, UPDATE, or DELETE query and persists to disk.
 * @param {string} sql
 * @param {Array} [params=[]]
 * @returns {{ lastInsertRowid: number, changes: number }}
 */
export function execute(sql, params = []) {
  const db = getDb();
  const stmt = db.prepare(sql);
  stmt.bind(params);
  stmt.step();
  stmt.free();

  const changes = db.getRowsModified();
  const rowIdResult = queryOne('SELECT last_insert_rowid() AS id');
  const lastInsertRowid = rowIdResult ? Number(rowIdResult.id) : 0;

  if (!inTransaction) {
    persistDatabase();
  }
  return { lastInsertRowid, changes };
}

/**
 * Executes multiple statements inside a transaction, then persists once.
 * @param {Function} fn
 */
export function runInTransaction(fn) {
  const db = getDb();
  inTransaction = true;
  db.run('BEGIN TRANSACTION;');
  try {
    const result = fn();
    db.run('COMMIT;');
    inTransaction = false;
    persistDatabase();
    return result;
  } catch (err) {
    try {
      db.run('ROLLBACK;');
    } finally {
      inTransaction = false;
    }
    throw err;
  }
}

export function closeDatabase() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
