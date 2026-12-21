import { execute, queryAll, queryOne } from '../db/database.js';
import { PSU_CAMPUSES } from '../db/seed.js';
import { getRouteToCampus } from '../services/geoService.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import {
  requireNonEmptyString,
  requireNonNegativeNumber,
  requirePositiveNumber,
} from '../utils/validators.js';

function formatHouseRow(row, rooms = []) {
  let amenities = [];
  try {
    amenities = JSON.parse(row.amenities_json || '[]');
  } catch {
    amenities = [];
  }
  const availableBeds = rooms.reduce(
    (sum, r) => sum + (r.status === 'maintenance' ? 0 : Math.max(0, r.capacity - r.occupied_beds)),
    0
  );
  const minRent = rooms.length > 0 ? Math.min(...rooms.map((r) => Number(r.monthly_rent))) : null;

  return {
    ...row,
    inquiry_count: Number(row.inquiry_count || 0),
    image_url: row.image_url || '/images/houses/house-1.svg',
    amenities,
    rooms,
    available_beds: availableBeds,
    min_rent: minRent,
  };
}

export const listHouses = asyncHandler(async (req, res) => {
  const { campus, policy, maxRent, roomType, search, mine } = req.query;

  const houses = queryAll(
    `SELECT bh.*, u.full_name AS landlord_name, u.phone AS landlord_phone,
            (SELECT COUNT(*) FROM bookings b WHERE b.boarding_house_id = bh.id) AS inquiry_count
     FROM boarding_houses bh
     JOIN users u ON u.id = bh.landlord_id
     ORDER BY bh.distance_km ASC, bh.id ASC`
  );

  const allRooms = queryAll('SELECT * FROM rooms ORDER BY monthly_rent ASC');
  const roomsByHouse = new Map();
  for (const r of allRooms) {
    if (!roomsByHouse.has(r.boarding_house_id)) {
      roomsByHouse.set(r.boarding_house_id, []);
    }
    roomsByHouse.get(r.boarding_house_id).push(r);
  }

  let formatted = houses.map((h) => formatHouseRow(h, roomsByHouse.get(h.id) || []));

  if (mine === 'true' && req.user) {
    formatted = formatted.filter((h) => Number(h.landlord_id) === Number(req.user.id));
  }
  if (campus && campus !== 'ALL') {
    formatted = formatted.filter((h) => h.nearest_campus === campus);
  }
  if (policy && policy !== 'ALL') {
    formatted = formatted.filter((h) => h.gender_policy === policy);
  }
  if (maxRent && !Number.isNaN(Number(maxRent))) {
    const cap = Number(maxRent);
    formatted = formatted.filter((h) => h.rooms.some((r) => Number(r.monthly_rent) <= cap));
  }
  if (roomType && roomType !== 'ALL') {
    formatted = formatted.filter((h) => h.rooms.some((r) => r.room_type === roomType));
  }
  if (search && typeof search === 'string' && search.trim()) {
    const q = search.trim().toLowerCase();
    formatted = formatted.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.address.toLowerCase().includes(q) ||
        h.barangay.toLowerCase().includes(q) ||
        h.city.toLowerCase().includes(q)
    );
  }

  res.json({ houses: formatted, campuses: PSU_CAMPUSES });
});

export const getHouseById = asyncHandler(async (req, res) => {
  const houseId = Number(req.params.id);
  const house = queryOne(
    `SELECT bh.*, u.full_name AS landlord_name, u.phone AS landlord_phone,
            (SELECT COUNT(*) FROM bookings b WHERE b.boarding_house_id = bh.id) AS inquiry_count
     FROM boarding_houses bh
     JOIN users u ON u.id = bh.landlord_id
     WHERE bh.id = ?`,
    [houseId]
  );

  if (!house) {
    throw new AppError('Boarding house not found.', 404);
  }

  const rooms = queryAll(
    `SELECT r.*,
            (SELECT COUNT(*) FROM bookings b WHERE b.room_id = r.id) AS inquiry_count
     FROM rooms r
     WHERE r.boarding_house_id = ?
     ORDER BY r.monthly_rent ASC`,
    [houseId]
  );

  res.json({ house: formatHouseRow(house, rooms) });
});

export const createHouse = asyncHandler(async (req, res) => {
  const name = requireNonEmptyString(req.body.name, 'Boarding house name', 3);
  const address = requireNonEmptyString(req.body.address, 'Address', 5);
  const barangay = requireNonEmptyString(req.body.barangay, 'Barangay', 2);
  const city = requireNonEmptyString(req.body.city, 'City/Municipality', 2);
  const nearestCampus = req.body.nearest_campus;

  if (!PSU_CAMPUSES[nearestCampus]) {
    throw new AppError('Please choose a valid PSU campus.', 400);
  }

  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng) || lat < 4 || lat > 22 || lng < 115 || lng > 128) {
    throw new AppError('Coordinates must be valid latitude/longitude within the Philippines.', 400);
  }

  const allowedPolicies = ['Co-ed', 'Ladies Only', 'Gentlemen Only'];
  const genderPolicy = allowedPolicies.includes(req.body.gender_policy)
    ? req.body.gender_policy
    : 'Co-ed';
  const curfew = requireNonEmptyString(req.body.curfew || '10:00 PM', 'Curfew', 2);
  const houseRules = String(req.body.house_rules || '').trim();
  const amenities = Array.isArray(req.body.amenities)
    ? req.body.amenities.map((a) => String(a).trim()).filter(Boolean)
    : String(req.body.amenities || 'Wi-Fi, CCTV')
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean);

  const imageUrl = String(req.body.image_url || '').trim() || '/images/houses/house-1.svg';

  const route = await getRouteToCampus({ lat, lng, campus: nearestCampus });

  const insertRes = execute(
    `INSERT INTO boarding_houses (
      landlord_id, name, address, barangay, city, nearest_campus,
      lat, lng, distance_km, walk_minutes, amenities_json, house_rules, gender_policy, curfew, image_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      req.user.id,
      name,
      address,
      barangay,
      city,
      nearestCampus,
      lat,
      lng,
      route.distanceKm,
      route.walkMinutes,
      JSON.stringify(amenities),
      houseRules,
      genderPolicy,
      curfew,
      imageUrl,
    ]
  );

  const created = queryOne('SELECT * FROM boarding_houses WHERE id = ?', [insertRes.lastInsertRowid]);
  logAuditEvent('HOUSE_CREATED', `Landlord #${req.user.id} listed "${name}"`);

  res.status(201).json({ house: formatHouseRow(created, []), route });
});

export const updateHouse = asyncHandler(async (req, res) => {
  const houseId = Number(req.params.id);
  const existing = queryOne('SELECT * FROM boarding_houses WHERE id = ?', [houseId]);
  if (!existing) {
    throw new AppError('Boarding house not found.', 404);
  }
  if (Number(existing.landlord_id) !== Number(req.user.id)) {
    throw new AppError('You can only edit boarding houses you own.', 403);
  }

  const name = req.body.name
    ? requireNonEmptyString(req.body.name, 'Boarding house name', 3)
    : existing.name;
  const address = req.body.address
    ? requireNonEmptyString(req.body.address, 'Address', 5)
    : existing.address;
  const barangay = req.body.barangay
    ? requireNonEmptyString(req.body.barangay, 'Barangay', 2)
    : existing.barangay;
  const city = req.body.city ? requireNonEmptyString(req.body.city, 'City', 2) : existing.city;
  const curfew = req.body.curfew
    ? requireNonEmptyString(req.body.curfew, 'Curfew', 2)
    : existing.curfew;
  const houseRules =
    req.body.house_rules !== undefined ? String(req.body.house_rules).trim() : existing.house_rules;

  const allowedPolicies = ['Co-ed', 'Ladies Only', 'Gentlemen Only'];
  const genderPolicy = req.body.gender_policy
    ? allowedPolicies.includes(req.body.gender_policy)
      ? req.body.gender_policy
      : (() => {
          throw new AppError('Invalid gender policy.', 400);
        })()
    : existing.gender_policy;

  const amenitiesJson = req.body.amenities
    ? JSON.stringify(
        Array.isArray(req.body.amenities)
          ? req.body.amenities
          : String(req.body.amenities)
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
      )
    : existing.amenities_json;

  execute(
    `UPDATE boarding_houses
     SET name = ?, address = ?, barangay = ?, city = ?, curfew = ?,
         house_rules = ?, gender_policy = ?, amenities_json = ?
     WHERE id = ?`,
    [name, address, barangay, city, curfew, houseRules, genderPolicy, amenitiesJson, houseId]
  );

  const updated = queryOne('SELECT * FROM boarding_houses WHERE id = ?', [houseId]);
  const rooms = queryAll('SELECT * FROM rooms WHERE boarding_house_id = ?', [houseId]);
  res.json({ house: formatHouseRow(updated, rooms) });
});

export const deleteHouse = asyncHandler(async (req, res) => {
  const houseId = Number(req.params.id);
  const existing = queryOne('SELECT * FROM boarding_houses WHERE id = ?', [houseId]);
  if (!existing) {
    throw new AppError('Boarding house not found.', 404);
  }
  if (Number(existing.landlord_id) !== Number(req.user.id)) {
    throw new AppError('You can only delete boarding houses you own.', 403);
  }

  execute('DELETE FROM boarding_houses WHERE id = ?', [houseId]);
  logAuditEvent('HOUSE_DELETED', `Landlord #${req.user.id} removed house #${houseId}`);
  res.status(204).send();
});

export const createRoom = asyncHandler(async (req, res) => {
  const houseId = Number(req.params.houseId);
  const house = queryOne('SELECT * FROM boarding_houses WHERE id = ?', [houseId]);
  if (!house) {
    throw new AppError('Boarding house not found.', 404);
  }
  if (Number(house.landlord_id) !== Number(req.user.id)) {
    throw new AppError('You can only add rooms to your own boarding houses.', 403);
  }

  const roomNumber = requireNonEmptyString(req.body.room_number, 'Room number', 1);
  const allowedTypes = ['Solo', 'Twin', 'Quad', 'Bedspace'];
  if (!allowedTypes.includes(req.body.room_type)) {
    throw new AppError('Room type must be Solo, Twin, Quad, or Bedspace.', 400);
  }

  const monthlyRent = requirePositiveNumber(req.body.monthly_rent, 'Monthly rent');
  const utilitiesFee = requireNonNegativeNumber(req.body.utilities_fee, 'Utilities fee', 300);
  const capacity = Math.round(requirePositiveNumber(req.body.capacity, 'Capacity'));
  const description = String(req.body.description || '').trim();

  const insertRes = execute(
    `INSERT INTO rooms (
      boarding_house_id, room_number, room_type, monthly_rent,
      utilities_fee, capacity, occupied_beds, status, description
    ) VALUES (?, ?, ?, ?, ?, ?, 0, 'available', ?)`,
    [houseId, roomNumber, req.body.room_type, monthlyRent, utilitiesFee, capacity, description]
  );

  const room = queryOne('SELECT * FROM rooms WHERE id = ?', [insertRes.lastInsertRowid]);
  res.status(201).json({ room });
});

export const updateRoom = asyncHandler(async (req, res) => {
  const roomId = Number(req.params.id);
  const room = queryOne(
    `SELECT r.*, bh.landlord_id
     FROM rooms r
     JOIN boarding_houses bh ON bh.id = r.boarding_house_id
     WHERE r.id = ?`,
    [roomId]
  );

  if (!room) {
    throw new AppError('Room not found.', 404);
  }
  if (Number(room.landlord_id) !== Number(req.user.id)) {
    throw new AppError('You can only update rooms in your own boarding houses.', 403);
  }

  const monthlyRent =
    req.body.monthly_rent !== undefined
      ? requirePositiveNumber(req.body.monthly_rent, 'Monthly rent')
      : Number(room.monthly_rent);
  const utilitiesFee =
    req.body.utilities_fee !== undefined
      ? requireNonNegativeNumber(req.body.utilities_fee, 'Utilities fee')
      : Number(room.utilities_fee);
  const capacity =
    req.body.capacity !== undefined
      ? Math.round(requirePositiveNumber(req.body.capacity, 'Capacity'))
      : Number(room.capacity);

  if (capacity < Number(room.occupied_beds)) {
    throw new AppError('Capacity cannot be less than currently occupied beds.', 400);
  }

  const allowedStatuses = ['available', 'occupied', 'maintenance'];
  const status = req.body.status
    ? allowedStatuses.includes(req.body.status)
      ? req.body.status
      : (() => {
          throw new AppError('Invalid room status.', 400);
        })()
    : room.status;
  const description =
    req.body.description !== undefined ? String(req.body.description).trim() : room.description;

  execute(
    `UPDATE rooms SET monthly_rent = ?, utilities_fee = ?, capacity = ?, status = ?, description = ?
     WHERE id = ?`,
    [monthlyRent, utilitiesFee, capacity, status, description, roomId]
  );

  const updated = queryOne('SELECT * FROM rooms WHERE id = ?', [roomId]);
  res.json({ room: updated });
});

export const deleteRoom = asyncHandler(async (req, res) => {
  const roomId = Number(req.params.id);
  const room = queryOne(
    `SELECT r.*, bh.landlord_id
     FROM rooms r
     JOIN boarding_houses bh ON bh.id = r.boarding_house_id
     WHERE r.id = ?`,
    [roomId]
  );

  if (!room) {
    throw new AppError('Room not found.', 404);
  }
  if (Number(room.landlord_id) !== Number(req.user.id)) {
    throw new AppError('You can only delete rooms in your own boarding houses.', 403);
  }

  execute('DELETE FROM rooms WHERE id = ?', [roomId]);
  res.status(204).send();
});
