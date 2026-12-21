import { execute, queryAll, queryOne } from '../db/database.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { requireNonEmptyString } from '../utils/validators.js';

/**
 * Lists chat conversation threads for the signed-in user (grouped by boarding house + counterpart).
 */
export const listChatThreads = asyncHandler(async (req, res) => {
  const userId = Number(req.user.id);
  const rows = queryAll(
    `SELECT m.*, bh.name AS house_name, bh.image_url,
            s.full_name AS sender_name, s.role AS sender_role,
            r.full_name AS receiver_name, r.role AS receiver_role
     FROM messages m
     JOIN boarding_houses bh ON bh.id = m.boarding_house_id
     JOIN users s ON s.id = m.sender_id
     JOIN users r ON r.id = m.receiver_id
     WHERE m.sender_id = ? OR m.receiver_id = ?
     ORDER BY m.id DESC`,
    [userId, userId]
  );

  const threadMap = new Map();
  for (const row of rows) {
    const isMeSender = Number(row.sender_id) === userId;
    const partnerId = isMeSender ? Number(row.receiver_id) : Number(row.sender_id);
    const partnerName = isMeSender ? row.receiver_name : row.sender_name;
    const partnerRole = isMeSender ? row.receiver_role : row.sender_role;
    const key = `${row.boarding_house_id}:${partnerId}`;

    if (!threadMap.has(key)) {
      threadMap.set(key, {
        boarding_house_id: Number(row.boarding_house_id),
        house_name: row.house_name,
        image_url: row.image_url,
        partner_id: partnerId,
        partner_name: partnerName,
        partner_role: partnerRole,
        last_message: row.message,
        last_at: row.created_at,
        unread_count: 0,
      });
    }
    if (!isMeSender && Number(row.is_read) === 0) {
      threadMap.get(key).unread_count += 1;
    }
  }

  res.json({ threads: Array.from(threadMap.values()) });
});

/**
 * Fetches messages for a specific boarding house + conversation partner and marks incoming as read.
 */
export const listMessages = asyncHandler(async (req, res) => {
  const userId = Number(req.user.id);
  const houseId = Number(req.query.houseId);
  if (!houseId || Number.isNaN(houseId)) {
    throw new AppError('Valid houseId is required.', 400);
  }

  const house = queryOne('SELECT * FROM boarding_houses WHERE id = ?', [houseId]);
  if (!house) {
    throw new AppError('Boarding house not found.', 404);
  }

  const partnerId = req.query.partnerId ? Number(req.query.partnerId) : Number(house.landlord_id);
  if (!partnerId || Number.isNaN(partnerId)) {
    throw new AppError('Valid partnerId is required.', 400);
  }

  // Mark incoming messages as read
  execute(
    `UPDATE messages SET is_read = 1
     WHERE boarding_house_id = ? AND sender_id = ? AND receiver_id = ? AND is_read = 0`,
    [houseId, partnerId, userId]
  );

  const messages = queryAll(
    `SELECT m.*, s.full_name AS sender_name, s.role AS sender_role
     FROM messages m
     JOIN users s ON s.id = m.sender_id
     WHERE m.boarding_house_id = ?
       AND ((m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?))
     ORDER BY m.id ASC`,
    [houseId, userId, partnerId, partnerId, userId]
  );

  res.json({
    house: { id: house.id, name: house.name, landlord_id: house.landlord_id },
    partnerId,
    messages,
  });
});

/**
 * Sends a chat message between a tenant and a landlord.
 */
export const sendMessage = asyncHandler(async (req, res) => {
  const userId = Number(req.user.id);
  const houseId = Number(req.body.boarding_house_id);
  const messageText = requireNonEmptyString(req.body.message, 'Message', 1);

  if (!houseId || Number.isNaN(houseId)) {
    throw new AppError('Valid boarding_house_id is required.', 400);
  }

  const house = queryOne('SELECT * FROM boarding_houses WHERE id = ?', [houseId]);
  if (!house) {
    throw new AppError('Boarding house not found.', 404);
  }

  let receiverId = req.body.receiver_id ? Number(req.body.receiver_id) : Number(house.landlord_id);
  if (req.user.role === 'landlord' && !req.body.receiver_id) {
    throw new AppError('Landlords must specify receiver_id (tenant) when replying.', 400);
  }
  if (receiverId === userId) {
    throw new AppError('You cannot send a chat message to yourself.', 400);
  }

  const receiver = queryOne('SELECT id, full_name, role FROM users WHERE id = ?', [receiverId]);
  if (!receiver) {
    throw new AppError('Recipient user not found.', 404);
  }

  const insertRes = execute(
    `INSERT INTO messages (boarding_house_id, sender_id, receiver_id, message)
     VALUES (?, ?, ?, ?)`,
    [houseId, userId, receiverId, messageText]
  );

  const created = queryOne(
    `SELECT m.*, s.full_name AS sender_name, s.role AS sender_role
     FROM messages m
     JOIN users s ON s.id = m.sender_id
     WHERE m.id = ?`,
    [insertRes.lastInsertRowid]
  );

  logAuditEvent('CHAT_MESSAGE', `User #${userId} messaged User #${receiverId} on House #${houseId}`);
  res.status(201).json({ message: created });
});
