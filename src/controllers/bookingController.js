import { execute, queryAll, queryOne, runInTransaction } from '../db/database.js';
import { listEmailLogsForUser, sendBookingApprovalEmail } from '../services/emailService.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { requireDateString } from '../utils/validators.js';

export const getMyEmailLogs = asyncHandler(async (req, res) => {
  const emails = listEmailLogsForUser(req.user.email);
  res.json({ emails });
});

export const listBookings = asyncHandler(async (req, res) => {
  let bookings;
  if (req.user.role === 'tenant') {
    bookings = queryAll(
      `SELECT b.*, bh.name AS house_name, bh.address, bh.nearest_campus,
              r.room_number, r.room_type, r.monthly_rent, r.utilities_fee,
              u.full_name AS landlord_name, u.phone AS landlord_phone
       FROM bookings b
       JOIN boarding_houses bh ON bh.id = b.boarding_house_id
       JOIN rooms r ON r.id = b.room_id
       JOIN users u ON u.id = bh.landlord_id
       WHERE b.tenant_id = ?
       ORDER BY b.id DESC`,
      [req.user.id]
    );
  } else {
    bookings = queryAll(
      `SELECT b.*, bh.name AS house_name, bh.nearest_campus,
              r.room_number, r.room_type, r.monthly_rent, r.utilities_fee,
              t.full_name AS tenant_name, t.email AS tenant_email, t.phone AS tenant_phone
       FROM bookings b
       JOIN boarding_houses bh ON bh.id = b.boarding_house_id
       JOIN rooms r ON r.id = b.room_id
       JOIN users t ON t.id = b.tenant_id
       WHERE bh.landlord_id = ?
       ORDER BY b.id DESC`,
      [req.user.id]
    );
  }

  res.json({ bookings });
});

export const createBooking = asyncHandler(async (req, res) => {
  const roomId = Number(req.body.room_id);
  const moveInDate = requireDateString(req.body.move_in_date, 'Move-in date');
  const notes = String(req.body.notes || '').trim();

  const room = queryOne('SELECT * FROM rooms WHERE id = ?', [roomId]);
  if (!room) {
    throw new AppError('Room not found.', 404);
  }
  if (room.status === 'maintenance' || Number(room.occupied_beds) >= Number(room.capacity)) {
    throw new AppError('This room currently has no available beds.', 400);
  }

  const duplicate = queryOne(
    `SELECT id FROM bookings
     WHERE tenant_id = ? AND room_id = ? AND status IN ('pending', 'approved', 'active')`,
    [req.user.id, roomId]
  );
  if (duplicate) {
    throw new AppError('You already have a pending or active booking for this room.', 409);
  }

  const insertRes = execute(
    `INSERT INTO bookings (tenant_id, room_id, boarding_house_id, move_in_date, notes, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
    [req.user.id, roomId, room.boarding_house_id, moveInDate, notes]
  );

  const booking = queryOne('SELECT * FROM bookings WHERE id = ?', [insertRes.lastInsertRowid]);
  logAuditEvent('BOOKING_CREATED', `Tenant #${req.user.id} requested Room #${roomId}`);
  res.status(201).json({ booking });
});

export const updateBookingStatus = asyncHandler(async (req, res) => {
  const bookingId = Number(req.params.id);
  const nextStatus = req.body.status;
  const allowed = ['approved', 'active', 'ended', 'rejected'];
  if (!allowed.includes(nextStatus)) {
    throw new AppError(`Status must be one of: ${allowed.join(', ')}.`, 400);
  }

  const booking = queryOne(
    `SELECT b.*, bh.landlord_id, bh.name AS house_name,
            t.email AS tenant_email, t.full_name AS tenant_name
     FROM bookings b
     JOIN boarding_houses bh ON bh.id = b.boarding_house_id
     JOIN users t ON t.id = b.tenant_id
     WHERE b.id = ?`,
    [bookingId]
  );

  if (!booking) {
    throw new AppError('Booking not found.', 404);
  }
  if (Number(booking.landlord_id) !== Number(req.user.id)) {
    throw new AppError('Only the property landlord can update this booking.', 403);
  }

  const room = queryOne('SELECT * FROM rooms WHERE id = ?', [booking.room_id]);
  if (!room) {
    throw new AppError('Associated room no longer exists.', 404);
  }

  const updated = runInTransaction(() => {
    const wasOccupying = booking.status === 'active';
    const willOccupy = nextStatus === 'active';

    if (!wasOccupying && willOccupy) {
      if (Number(room.occupied_beds) >= Number(room.capacity)) {
        throw new AppError('Cannot activate booking: room is already at full capacity.', 400);
      }
      const nextBeds = Number(room.occupied_beds) + 1;
      const nextRoomStatus = nextBeds >= Number(room.capacity) ? 'occupied' : 'available';
      execute('UPDATE rooms SET occupied_beds = ?, status = ? WHERE id = ?', [
        nextBeds,
        nextRoomStatus,
        room.id,
      ]);

      // Automatically issue initial monthly bill when tenancy becomes active
      const billingMonth = booking.move_in_date.slice(0, 7);
      const dueDate = `${billingMonth}-05`;
      execute(
        `INSERT INTO rent_bills (
          booking_id, tenant_id, boarding_house_id, room_id, billing_month,
          due_date, base_rent, utilities_fee, penalty, amount_paid, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'unpaid')`,
        [
          booking.id,
          booking.tenant_id,
          booking.boarding_house_id,
          room.id,
          billingMonth,
          dueDate,
          room.monthly_rent,
          room.utilities_fee,
        ]
      );
    } else if (wasOccupying && nextStatus === 'ended') {
      const nextBeds = Math.max(0, Number(room.occupied_beds) - 1);
      execute("UPDATE rooms SET occupied_beds = ?, status = 'available' WHERE id = ?", [
        nextBeds,
        room.id,
      ]);
    }

    execute(
      "UPDATE bookings SET status = ?, updated_at = datetime('now') WHERE id = ?",
      [nextStatus, bookingId]
    );
    return queryOne('SELECT * FROM bookings WHERE id = ?', [bookingId]);
  });

  logAuditEvent('BOOKING_UPDATED', `Booking #${bookingId} changed to ${nextStatus}`);

  let emailNotification = null;
  if (nextStatus === 'approved' || nextStatus === 'active') {
    emailNotification = await sendBookingApprovalEmail({
      toEmail: booking.tenant_email,
      tenantName: booking.tenant_name,
      houseName: booking.house_name,
      roomNumber: room.room_number,
      moveInDate: booking.move_in_date,
      status: nextStatus,
    });
  }

  res.json({ booking: updated, emailNotification });
});
