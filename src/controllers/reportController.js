import { queryAll } from '../db/database.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const MONTH_RE = /^\d{4}-\d{2}$/;

function buildLandlordReportData(landlordId, monthFilter) {
  const houses = queryAll(
    `SELECT id, name, nearest_campus, address, city
     FROM boarding_houses
     WHERE landlord_id = ?
     ORDER BY id ASC`,
    [landlordId]
  );

  const rooms = queryAll(
    `SELECT r.*
     FROM rooms r
     JOIN boarding_houses bh ON bh.id = r.boarding_house_id
     WHERE bh.landlord_id = ?`,
    [landlordId]
  );

  const bookings = queryAll(
    `SELECT b.*
     FROM bookings b
     JOIN boarding_houses bh ON bh.id = b.boarding_house_id
     WHERE bh.landlord_id = ?`,
    [landlordId]
  );

  const bills = queryAll(
    `SELECT rb.*
     FROM rent_bills rb
     JOIN boarding_houses bh ON bh.id = rb.boarding_house_id
     WHERE bh.landlord_id = ?`,
    [landlordId]
  );

  const rows = houses.map((h) => {
    const houseRooms = rooms.filter((r) => Number(r.boarding_house_id) === Number(h.id));
    const totalCapacity = houseRooms.reduce((sum, r) => sum + Number(r.capacity), 0);
    const occupiedBeds = houseRooms.reduce((sum, r) => sum + Number(r.occupied_beds), 0);
    const occupancyRate =
      totalCapacity > 0 ? Number(((occupiedBeds / totalCapacity) * 100).toFixed(1)) : 0;

    const houseBookings = bookings.filter((b) => {
      if (Number(b.boarding_house_id) !== Number(h.id)) return false;
      if (!monthFilter || monthFilter === 'ALL') return true;
      return (
        String(b.move_in_date || '').startsWith(monthFilter) ||
        String(b.created_at || '').startsWith(monthFilter)
      );
    });

    const houseBills = bills.filter((rb) => {
      if (Number(rb.boarding_house_id) !== Number(h.id)) return false;
      if (!monthFilter || monthFilter === 'ALL') return true;
      return rb.billing_month === monthFilter;
    });

    const totalBilled = houseBills.reduce(
      (sum, b) => sum + Number(b.base_rent) + Number(b.utilities_fee) + Number(b.penalty),
      0
    );
    const totalCollected = houseBills.reduce((sum, b) => sum + Number(b.amount_paid), 0);

    return {
      boarding_house_id: Number(h.id),
      house_name: h.name,
      nearest_campus: h.nearest_campus,
      city: h.city,
      total_rooms: houseRooms.length,
      total_capacity: totalCapacity,
      occupied_beds: occupiedBeds,
      occupancy_rate: occupancyRate,
      inquiries_count: houseBookings.length,
      pending_inquiries: houseBookings.filter((b) => b.status === 'pending').length,
      active_bookings: houseBookings.filter((b) => b.status === 'active').length,
      total_billed: Number(totalBilled.toFixed(2)),
      total_collected: Number(totalCollected.toFixed(2)),
    };
  });

  const mostOccupied =
    [...rows].sort((a, b) => b.occupancy_rate - a.occupancy_rate || b.occupied_beds - a.occupied_beds)[0] ||
    null;
  const mostInquired =
    [...rows].sort((a, b) => b.inquiries_count - a.inquiries_count || b.occupied_beds - a.occupied_beds)[0] ||
    null;

  const totals = {
    houses: rows.length,
    totalCapacity: rows.reduce((s, r) => s + r.total_capacity, 0),
    occupiedBeds: rows.reduce((s, r) => s + r.occupied_beds, 0),
    totalInquiries: rows.reduce((s, r) => s + r.inquiries_count, 0),
    totalCollected: Number(rows.reduce((s, r) => s + r.total_collected, 0).toFixed(2)),
  };

  return {
    month: monthFilter || 'ALL',
    totals,
    highlights: {
      mostOccupied,
      mostInquired,
    },
    properties: rows,
  };
}

export const getLandlordReport = asyncHandler(async (req, res) => {
  const month = req.query.month ? String(req.query.month).trim() : 'ALL';
  if (month !== 'ALL' && !MONTH_RE.test(month)) {
    throw new AppError('Month filter must be ALL or YYYY-MM format.', 400);
  }

  const report = buildLandlordReportData(req.user.id, month);
  res.json({ report });
});

export const exportLandlordReportCsv = asyncHandler(async (req, res) => {
  const month = req.query.month ? String(req.query.month).trim() : 'ALL';
  if (month !== 'ALL' && !MONTH_RE.test(month)) {
    throw new AppError('Month filter must be ALL or YYYY-MM format.', 400);
  }

  const report = buildLandlordReportData(req.user.id, month);
  const headers = [
    'Boarding House',
    'Campus',
    'City',
    'Occupied Beds',
    'Total Capacity',
    'Occupancy (%)',
    'Monthly Inquiries',
    'Pending Inquiries',
    'Active Tenants',
    'Total Billed (PHP)',
    'Collected (PHP)',
  ];

  const escapeCell = (v) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') ? `"${s.replaceAll('"', '""')}"` : s;
  };

  const lines = report.properties.map((p) =>
    [
      p.house_name,
      p.nearest_campus,
      p.city,
      p.occupied_beds,
      p.total_capacity,
      p.occupancy_rate,
      p.inquiries_count,
      p.pending_inquiries,
      p.active_bookings,
      p.total_billed,
      p.total_collected,
    ]
      .map(escapeCell)
      .join(',')
  );

  const csv = [headers.join(','), ...lines].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="boardtrack-landlord-report-${month}.csv"`
  );
  res.send(csv);
});
