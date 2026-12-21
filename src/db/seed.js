import { fileURLToPath } from 'node:url';
import {
  initDatabase,
  queryOne,
  execute,
  runInTransaction,
  closeDatabase,
} from './database.js';
import { hashPassword } from '../utils/cryptoHelper.js';

export const PSU_CAMPUSES = {
  'PSU Lingayen': { lat: 16.0265, lng: 120.2286, city: 'Lingayen' },
  'PSU Urdaneta': { lat: 15.9806, lng: 120.5742, city: 'Urdaneta City' },
  'PSU Bayambang': { lat: 15.8147, lng: 120.4539, city: 'Bayambang' },
  'PSU San Carlos': { lat: 15.9325, lng: 120.3489, city: 'San Carlos City' },
  'PSU Alaminos': { lat: 16.1566, lng: 119.9813, city: 'Alaminos City' },
};

const TENANT_NAMES = [
  'Carlo Mendoza',
  'Jasmine Villanueva',
  'Mark Anthony Soriano',
  'Bea Camille Bautista',
  'Joshua De Guzman',
  'Katrina Mae Aquino',
  'Paolo Gabriel Navarro',
  'Andrea Nicole Fernandez',
  'Christian Jay Estrada',
  'Patricia Anne Castillo',
  'Rafael Miguel Ramos',
  'Clarisse Joy Velasco',
  'Daniel Vincent Rosario',
  'Alyssa Grace Mangahas',
  'Jerome Adrian Macaraeg',
  'Trisha Mae Corpuz',
  'Kevin Lloyd Ferrer',
  'Bianca Sofia Pangilinan',
  'Vincent Paul Salazar',
  'Erica Denise Dizon',
  'Nico Angelo Palisoc',
  'Samantha Rose Manzano',
];

const LANDLORD_NAMES = [
  'Mang Roberto Castro',
  'Aling Teresita Reyes',
  'Elena Magno',
  'Hector Evangelista',
  'Marisol Carpio',
  'Danilo Cordero',
  'Lourdes De Vera',
  'Arturo Sison',
  'Celia Quinto',
  'Ramon Tuliao',
  'Erlinda Perez',
  'Victorino Abalos',
  'Natividad Garcia',
  'Efren Padilla',
  'Rosario Tamayo',
  'Gregorio Calimlim',
  'Margarita Arenas',
  'Rodolfo Viray',
  'Corazon Espinoza',
  'Bernardo Mislang',
];

const HOUSE_TEMPLATES = [
  { name: 'Casa Lingayen Dormitory', campus: 'PSU Lingayen', barangay: 'Poblacion', address: '14 Alvear St., Lingayen', lat: 16.0251, lng: 120.2312, policy: 'Ladies Only', curfew: '10:00 PM', amenities: ['Wi-Fi', 'CCTV', 'Study Lounge', 'Laundry Area'] },
  { name: 'Baywalk Student Suites', campus: 'PSU Lingayen', barangay: 'Maniboc', address: '88 Maramba Blvd., Lingayen', lat: 16.0308, lng: 120.2249, policy: 'Co-ed', curfew: '11:00 PM', amenities: ['Wi-Fi', 'Aircon Option', 'Kitchen', 'Parking'] },
  { name: 'Alvear Haven Boarding House', campus: 'PSU Lingayen', barangay: 'Tonton', address: '27 Ramos St., Lingayen', lat: 16.0219, lng: 120.2335, policy: 'Gentlemen Only', curfew: '10:30 PM', amenities: ['Wi-Fi', 'Water Dispenser', 'Bike Rack'] },
  { name: 'Libsong Ridge Residences', campus: 'PSU Lingayen', barangay: 'Libsong West', address: '105 Artacho St., Lingayen', lat: 16.0289, lng: 120.2218, policy: 'Co-ed', curfew: 'No Curfew', amenities: ['Wi-Fi', 'CCTV', 'Shared Kitchen', 'Backup Power'] },
  { name: 'Maramba Scholars Lodge', campus: 'PSU Lingayen', barangay: 'Poblacion', address: '52 Solis St., Lingayen', lat: 16.0242, lng: 120.2261, policy: 'Ladies Only', curfew: '9:30 PM', amenities: ['Wi-Fi', 'CCTV', 'Study Desk', 'Laundry Area'] },
  { name: 'San Vicente University Pad', campus: 'PSU Urdaneta', barangay: 'San Vicente', address: '31 McArthur Hwy, Urdaneta City', lat: 15.9788, lng: 120.5715, policy: 'Co-ed', curfew: '11:00 PM', amenities: ['Wi-Fi', 'CCTV', 'Aircon Option', 'Printing Nook'] },
  { name: 'Nancayasan Student Hub', campus: 'PSU Urdaneta', barangay: 'Nancayasan', address: '19 Alexander St., Urdaneta City', lat: 15.9735, lng: 120.5778, policy: 'Ladies Only', curfew: '10:00 PM', amenities: ['Wi-Fi', 'CCTV', 'Kitchen', 'Water Included'] },
  { name: 'Poblacion Corner Dorm', campus: 'PSU Urdaneta', barangay: 'Poblacion', address: '77 Bonifacio St., Urdaneta City', lat: 15.9834, lng: 120.5701, policy: 'Gentlemen Only', curfew: '11:00 PM', amenities: ['Wi-Fi', 'Parking', 'Laundry Area'] },
  { name: 'Catablan Garden Rooms', campus: 'PSU Urdaneta', barangay: 'Catablan', address: '42 Ambrosio St., Urdaneta City', lat: 15.9852, lng: 120.5794, policy: 'Co-ed', curfew: '10:30 PM', amenities: ['Wi-Fi', 'Study Lounge', 'CCTV', 'Garden Patio'] },
  { name: 'Urdaneta Tech Scholars Home', campus: 'PSU Urdaneta', barangay: 'San Vicente', address: '118 Rizal Ave., Urdaneta City', lat: 15.9815, lng: 120.5762, policy: 'Ladies Only', curfew: '10:00 PM', amenities: ['Fiber Wi-Fi', 'CCTV', 'Study Lounge', 'Kitchen'] },
  { name: 'Zone IV Campus Quarters', campus: 'PSU Bayambang', barangay: 'Zone IV', address: '9 Quezon Blvd., Bayambang', lat: 15.8132, lng: 120.4561, policy: 'Co-ed', curfew: '10:00 PM', amenities: ['Wi-Fi', 'CCTV', 'Laundry Area'] },
  { name: 'Cadre Road Boarding Suites', campus: 'PSU Bayambang', barangay: 'Cadre Site', address: '63 Cadre Rd., Bayambang', lat: 15.8174, lng: 120.4512, policy: 'Ladies Only', curfew: '9:30 PM', amenities: ['Wi-Fi', 'Study Desk', 'CCTV', 'Kitchen'] },
  { name: 'Magsaysay Scholars Inn', campus: 'PSU Bayambang', barangay: 'Magsaysay', address: '22 Rizal St., Bayambang', lat: 15.8118, lng: 120.4495, policy: 'Gentlemen Only', curfew: '10:30 PM', amenities: ['Wi-Fi', 'Bike Rack', 'Water Included'] },
  { name: 'Bani Breeze Student Dorm', campus: 'PSU Bayambang', barangay: 'Bani', address: '45 Zamora St., Bayambang', lat: 15.8188, lng: 120.4583, policy: 'Co-ed', curfew: '11:00 PM', amenities: ['Wi-Fi', 'CCTV', 'Shared Kitchen'] },
  { name: 'San Carlos Heritage Rooms', campus: 'PSU San Carlos', barangay: 'Roxas Blvd', address: '12 Mabini St., San Carlos City', lat: 15.9309, lng: 120.3468, policy: 'Ladies Only', curfew: '10:00 PM', amenities: ['Wi-Fi', 'CCTV', 'Study Lounge', 'Aircon Option'] },
  { name: 'Palospos Student Residence', campus: 'PSU San Carlos', barangay: 'Palospos', address: '81 Burgos St., San Carlos City', lat: 15.9351, lng: 120.3519, policy: 'Co-ed', curfew: '10:30 PM', amenities: ['Wi-Fi', 'Parking', 'Laundry Area'] },
  { name: 'Perez Blvd Dormitory', campus: 'PSU San Carlos', barangay: 'Poblacion', address: '39 Perez Blvd., San Carlos City', lat: 15.9288, lng: 120.3504, policy: 'Gentlemen Only', curfew: '11:00 PM', amenities: ['Wi-Fi', 'Water Dispenser', 'CCTV'] },
  { name: 'Ilang Courtyard Boarding', campus: 'PSU San Carlos', barangay: 'Ilang', address: '54 Padilla St., San Carlos City', lat: 15.9344, lng: 120.3442, policy: 'Co-ed', curfew: 'No Curfew', amenities: ['Wi-Fi', 'Kitchen', 'Study Lounge'] },
  { name: 'Hundred Islands View Dorm', campus: 'PSU Alaminos', barangay: 'Poblacion', address: '16 Marcos Ave., Alaminos City', lat: 16.1551, lng: 119.9838, policy: 'Co-ed', curfew: '10:30 PM', amenities: ['Wi-Fi', 'CCTV', 'Laundry Area', 'Kitchen'] },
  { name: 'Bolosan Bay Boarding House', campus: 'PSU Alaminos', barangay: 'Bolosan', address: '91 Quezon Ave., Alaminos City', lat: 16.1592, lng: 119.9789, policy: 'Ladies Only', curfew: '10:00 PM', amenities: ['Wi-Fi', 'CCTV', 'Study Desk'] },
  { name: 'San Vicente Alaminos Pad', campus: 'PSU Alaminos', barangay: 'San Vicente', address: '28 Montemayor St., Alaminos City', lat: 16.1534, lng: 119.9791, policy: 'Gentlemen Only', curfew: '11:00 PM', amenities: ['Wi-Fi', 'Bike Rack', 'Water Included'] },
  { name: 'Lucap Gateway Student Home', campus: 'PSU Alaminos', barangay: 'Tanaytay', address: '67 Lucap Rd., Alaminos City', lat: 16.1605, lng: 119.9854, policy: 'Co-ed', curfew: '10:30 PM', amenities: ['Wi-Fi', 'Aircon Option', 'CCTV', 'Parking'] },
];

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

function slugifyEmail(name, domain) {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')}@${domain}`;
}

/**
 * Populates the database with realistic sample users (22 tenants, 20 landlords),
 * 22 boarding houses, 44 rooms, 25 bookings, 45 rent bills, and 25 payments.
 * @param {{ force?: boolean }} [options]
 * @returns {{ seeded: boolean, counts: object }}
 */
export function seedDatabase({ force = false } = {}) {
  const existing = queryOne('SELECT COUNT(*) AS cnt FROM users');
  if (!force && existing && Number(existing.cnt) > 0) {
    return { seeded: false, counts: getTableCounts() };
  }

  const campusKeys = Object.keys(PSU_CAMPUSES);
  const defaultTenantHash = hashPassword('StudentPass123!');
  const defaultLandlordHash = hashPassword('LandlordPass123!');

  runInTransaction(() => {
    if (force) {
      execute('DELETE FROM payments');
      execute('DELETE FROM rent_bills');
      execute('DELETE FROM bookings');
      execute('DELETE FROM rooms');
      execute('DELETE FROM boarding_houses');
      execute('DELETE FROM users');
    }

    const tenantIds = [];
    TENANT_NAMES.forEach((name, idx) => {
      const email = idx === 0 ? 'tenant.demo@psu-student.test' : slugifyEmail(name, 'psu-student.test');
      const campus = campusKeys[idx % campusKeys.length];
      const phone = `0917${String(1000000 + idx * 4321).slice(0, 7)}`;
      const res = execute(
        `INSERT INTO users (full_name, email, password_hash, role, phone, campus)
         VALUES (?, ?, ?, 'tenant', ?, ?)`,
        [name, email, defaultTenantHash, phone, campus]
      );
      tenantIds.push(res.lastInsertRowid);
    });

    const landlordIds = [];
    LANDLORD_NAMES.forEach((name, idx) => {
      const email = idx === 0 ? 'landlord.demo@psu-landlord.test' : slugifyEmail(name, 'psu-landlord.test');
      const campus = campusKeys[idx % campusKeys.length];
      const phone = `0928${String(2000000 + idx * 5123).slice(0, 7)}`;
      const res = execute(
        `INSERT INTO users (full_name, email, password_hash, role, phone, campus)
         VALUES (?, ?, ?, 'landlord', ?, ?)`,
        [name, email, defaultLandlordHash, phone, campus]
      );
      landlordIds.push(res.lastInsertRowid);
    });

    const houseIds = [];
    const roomsList = [];

    HOUSE_TEMPLATES.forEach((tpl, idx) => {
      const landlordId = landlordIds[idx % landlordIds.length];
      const campusInfo = PSU_CAMPUSES[tpl.campus];
      const distanceKm = haversineKm(tpl.lat, tpl.lng, campusInfo.lat, campusInfo.lng);
      const walkMinutes = Math.max(3, Math.round((distanceKm / 4.5) * 60));

      const imageUrl = `/images/houses/house-${(idx % 4) + 1}.svg`;
      const amenities = tpl.amenities.map((a) => (a === 'Wi-Fi' ? 'Free Wi-Fi' : a));

      const houseRes = execute(
        `INSERT INTO boarding_houses (
          landlord_id, name, address, barangay, city, nearest_campus,
          lat, lng, distance_km, walk_minutes, amenities_json, house_rules, gender_policy, curfew, image_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          landlordId,
          tpl.name,
          tpl.address,
          tpl.barangay,
          campusInfo.city,
          tpl.campus,
          tpl.lat,
          tpl.lng,
          distanceKm,
          walkMinutes,
          JSON.stringify(amenities),
          'No smoking indoors. Quiet hours begin at 10:00 PM. Visitors allowed in common area until 8:00 PM.',
          tpl.policy,
          tpl.curfew,
          imageUrl,
        ]
      );
      const houseId = houseRes.lastInsertRowid;
      houseIds.push(houseId);

      // Create 2 rooms per house = 44 rooms
      const roomConfigs = [
        {
          room_number: `${101 + idx}`,
          room_type: idx % 2 === 0 ? 'Bedspace' : 'Twin',
          monthly_rent: 2000 + (idx % 5) * 250,
          utilities_fee: 300,
          capacity: idx % 2 === 0 ? 4 : 2,
          description: 'Well-ventilated room with individual study desk, locker, and electric fan.',
        },
        {
          room_number: `${201 + idx}`,
          room_type: idx % 3 === 0 ? 'Solo' : 'Quad',
          monthly_rent: idx % 3 === 0 ? 4200 + (idx % 4) * 300 : 2500 + (idx % 4) * 200,
          utilities_fee: idx % 3 === 0 ? 500 : 350,
          capacity: idx % 3 === 0 ? 1 : 4,
          description: 'Bright upper-floor unit near campus gate with fast Wi-Fi coverage.',
        },
      ];

      roomConfigs.forEach((rc) => {
        const roomRes = execute(
          `INSERT INTO rooms (
            boarding_house_id, room_number, room_type, monthly_rent,
            utilities_fee, capacity, occupied_beds, status, description
          ) VALUES (?, ?, ?, ?, ?, ?, 0, 'available', ?)`,
          [
            houseId,
            rc.room_number,
            rc.room_type,
            rc.monthly_rent,
            rc.utilities_fee,
            rc.capacity,
            rc.description,
          ]
        );
        roomsList.push({
          id: roomRes.lastInsertRowid,
          boarding_house_id: houseId,
          monthly_rent: rc.monthly_rent,
          utilities_fee: rc.utilities_fee,
          capacity: rc.capacity,
          occupied_beds: 0,
        });
      });
    });

    // Seed 25 bookings across tenants and rooms
    const bookingIds = [];
    for (let i = 0; i < 25; i++) {
      const tenantId = tenantIds[i % tenantIds.length];
      const room = roomsList[i % roomsList.length];
      let status = 'active';
      if (i >= 20 && i < 23) status = 'pending';
      if (i >= 23) status = 'ended';

      const moveInDay = String((i % 20) + 1).padStart(2, '0');
      const moveInDate = `2026-08-${moveInDay}`;
      const bookingRes = execute(
        `INSERT INTO bookings (tenant_id, room_id, boarding_house_id, move_in_date, notes, status)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          tenantId,
          room.id,
          room.boarding_house_id,
          moveInDate,
          `BSIT student move-in for 1st Semester SY 2026-2027 (ref #${i + 1})`,
          status,
        ]
      );

      if (status === 'active') {
        room.occupied_beds += 1;
        const nextRoomStatus = room.occupied_beds >= room.capacity ? 'occupied' : 'available';
        execute('UPDATE rooms SET occupied_beds = ?, status = ? WHERE id = ?', [
          room.occupied_beds,
          nextRoomStatus,
          room.id,
        ]);
      }

      bookingIds.push({
        id: bookingRes.lastInsertRowid,
        tenant_id: tenantId,
        room_id: room.id,
        boarding_house_id: room.boarding_house_id,
        base_rent: room.monthly_rent,
        utilities_fee: room.utilities_fee,
        status,
      });
    }

    // Seed 45 rent_bills (Oct, Nov, Dec 2026) and 25 payments
    const months = [
      { month: '2026-10', due: '2026-10-05' },
      { month: '2026-11', due: '2026-11-05' },
      { month: '2026-12', due: '2026-12-05' },
    ];

    let billCount = 0;
    let paymentCount = 0;

    for (let i = 0; i < 20; i++) {
      const b = bookingIds[i];
      for (let mIdx = 0; mIdx < months.length; mIdx++) {
        if (billCount >= 45) break;
        const m = months[mIdx];
        const total = b.base_rent + b.utilities_fee;

        let status = 'paid';
        let penalty = 0;
        let amountPaid = total;

        if (m.month === '2026-11' && i % 4 === 1) {
          status = 'overdue';
          penalty = Number((total * 0.02).toFixed(2));
          amountPaid = 0;
        } else if (m.month === '2026-12') {
          if (i % 3 === 0) {
            status = 'unpaid';
            amountPaid = 0;
          } else if (i % 3 === 1) {
            status = 'overdue';
            penalty = Number((total * 0.02).toFixed(2));
            amountPaid = 0;
          } else {
            status = 'partial';
            amountPaid = Math.round(total * 0.5);
          }
        }

        const billRes = execute(
          `INSERT INTO rent_bills (
            booking_id, tenant_id, boarding_house_id, room_id, billing_month,
            due_date, base_rent, utilities_fee, penalty, amount_paid, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            b.id,
            b.tenant_id,
            b.boarding_house_id,
            b.room_id,
            m.month,
            m.due,
            b.base_rent,
            b.utilities_fee,
            penalty,
            amountPaid,
            status,
          ]
        );
        billCount++;

        if (amountPaid > 0 && paymentCount < 25) {
          const methods = ['cash', 'gcash', 'sandbox'];
          const method = methods[paymentCount % methods.length];
          const provider = method === 'sandbox' ? 'xendit-sandbox' : method;
          const receiptNo = `OR-2026${m.month.slice(5)}05-${String(100001 + paymentCount).padStart(6, '0')}`;
          execute(
            `INSERT INTO payments (
              bill_id, tenant_id, receipt_no, amount, method, provider,
              external_id, channel, status, paid_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?)`,
            [
              billRes.lastInsertRowid,
              b.tenant_id,
              receiptNo,
              amountPaid,
              method,
              provider,
              `BT-${billRes.lastInsertRowid}-${paymentCount + 1}`,
              method === 'gcash' ? 'GCASH' : method === 'sandbox' ? 'QRPH' : 'CASH',
              `${m.month}-04 14:30:00`,
            ]
          );
          paymentCount++;
        }
      }
    }

    // Seed sample tenant <-> landlord chat messages
    if (houseIds.length > 0 && tenantIds.length > 0 && landlordIds.length > 0) {
      execute(
        `INSERT INTO messages (boarding_house_id, sender_id, receiver_id, message, is_read)
         VALUES (?, ?, ?, ?, 1)`,
        [houseIds[0], tenantIds[0], landlordIds[0], 'Hello po! Is Free Wi-Fi included in Room 101 monthly rent?']
      );
      execute(
        `INSERT INTO messages (boarding_house_id, sender_id, receiver_id, message, is_read)
         VALUES (?, ?, ?, ?, 1)`,
        [houseIds[0], landlordIds[0], tenantIds[0], 'Yes! Fiber Free Wi-Fi and drinking water are included. You can visit anytime from 9 AM to 5 PM.']
      );
    }
  });

  return { seeded: true, counts: getTableCounts() };
}

export function getTableCounts() {
  return {
    tenants: Number(queryOne("SELECT COUNT(*) AS cnt FROM users WHERE role = 'tenant'").cnt),
    landlords: Number(queryOne("SELECT COUNT(*) AS cnt FROM users WHERE role = 'landlord'").cnt),
    boarding_houses: Number(queryOne('SELECT COUNT(*) AS cnt FROM boarding_houses').cnt),
    rooms: Number(queryOne('SELECT COUNT(*) AS cnt FROM rooms').cnt),
    bookings: Number(queryOne('SELECT COUNT(*) AS cnt FROM bookings').cnt),
    rent_bills: Number(queryOne('SELECT COUNT(*) AS cnt FROM rent_bills').cnt),
    payments: Number(queryOne('SELECT COUNT(*) AS cnt FROM payments').cnt),
  };
}

// Run directly when executed via `npm run seed`
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  initDatabase()
    .then(() => {
      const result = seedDatabase({ force: true });
      console.log('Seed complete:', JSON.stringify(result.counts, null, 2));
      closeDatabase();
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
