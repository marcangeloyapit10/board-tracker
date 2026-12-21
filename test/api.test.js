import { after, before, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { closeDatabase, initDatabase } from '../src/db/database.js';
import { seedDatabase } from '../src/db/seed.js';

let server;
let baseUrl;
let tenantToken;
let landlordToken;

describe('BoardTrack PSU REST API end-to-end tests', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    await initDatabase(':memory:');
    seedDatabase({ force: true });

    // Mock external OSRM/Nominatim calls while letting localhost test requests pass through
    const realFetch = globalThis.fetch;
    mock.method(globalThis, 'fetch', async (url, options) => {
      const target = String(url);
      if (target.includes('route/v1/foot')) {
        return {
          ok: true,
          json: async () => ({ routes: [{ distance: 420, duration: 300 }] }),
        };
      }
      return realFetch(url, options);
    });

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    // Sign in demo tenant and demo landlord
    const tRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'tenant.demo@psu-student.test',
        password: 'StudentPass123!',
      }),
    });
    tenantToken = (await tRes.json()).token;

    const lRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'landlord.demo@psu-landlord.test',
        password: 'LandlordPass123!',
      }),
    });
    landlordToken = (await lRes.json()).token;
  });

  after(async () => {
    mock.restoreAll();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    closeDatabase();
  });

  test('seeded counts have 20+ users per role and 20+ records per main table', async () => {
    const res = await fetch(`${baseUrl}/api/system/audit`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.counts.tenants >= 20);
    assert.ok(data.counts.landlords >= 20);
    assert.ok(data.counts.boarding_houses >= 20);
    assert.ok(data.counts.rooms >= 20);
    assert.ok(data.counts.bookings >= 20);
    assert.ok(data.counts.rent_bills >= 20);
    assert.ok(data.counts.payments >= 20);
  });

  test('POST /api/auth/register creates new user (201) and rejects duplicate email (409)', async () => {
    const payload = {
      full_name: 'Panel Test Student',
      email: 'panel.student@psu-student.test',
      password: 'Password123!',
      role: 'tenant',
      phone: '09171112222',
      campus: 'PSU Urdaneta',
    };
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(res.status, 201);
    const created = await res.json();
    assert.equal(created.user.email, payload.email);
    assert.ok(created.token);

    const dup = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(dup.status, 409);
  });

  test('GET /api/houses returns listings and 404 on unknown house ID', async () => {
    const res = await fetch(`${baseUrl}/api/houses?campus=PSU%20Lingayen`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.houses.length >= 5);

    const missing = await fetch(`${baseUrl}/api/houses/999999`);
    assert.equal(missing.status, 404);
    const errJson = await missing.json();
    assert.ok(errJson.error);
  });

  test('Landlord house CRUD, validation (400), and RBAC enforcement (403)', async () => {
    // Tenant blocked from creating boarding house (403)
    const forbidden = await fetch(`${baseUrl}/api/houses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tenantToken}`,
      },
      body: JSON.stringify({ name: 'Test House' }),
    });
    assert.equal(forbidden.status, 403);

    // Invalid coordinates return 400
    const badReq = await fetch(`${baseUrl}/api/houses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${landlordToken}`,
      },
      body: JSON.stringify({
        name: 'Bad Coords Dorm',
        address: '12 Rizal St.',
        barangay: 'Poblacion',
        city: 'Lingayen',
        nearest_campus: 'PSU Lingayen',
        lat: 999,
        lng: 120,
      }),
    });
    assert.equal(badReq.status, 400);

    // Valid house creation (with OSRM fallback mocked or fast offline)
    const createdRes = await fetch(`${baseUrl}/api/houses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${landlordToken}`,
      },
      body: JSON.stringify({
        name: 'Emerald Test Dormitory',
        address: '45 Alvear St.',
        barangay: 'Poblacion',
        city: 'Lingayen',
        nearest_campus: 'PSU Lingayen',
        lat: 16.026,
        lng: 120.229,
        gender_policy: 'Co-ed',
      }),
    });
    assert.equal(createdRes.status, 201);
    const { house } = await createdRes.json();

    // Update house (200)
    const updateRes = await fetch(`${baseUrl}/api/houses/${house.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${landlordToken}`,
      },
      body: JSON.stringify({ curfew: '11:30 PM' }),
    });
    assert.equal(updateRes.status, 200);
    assert.equal((await updateRes.json()).house.curfew, '11:30 PM');

    // Delete house (204)
    const delRes = await fetch(`${baseUrl}/api/houses/${house.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${landlordToken}` },
    });
    assert.equal(delRes.status, 204);
  });

  test('Online sandbox checkout + signed webhook verifies signature and marks bill paid', async () => {
    // Get demo tenant unpaid bill
    const billsRes = await fetch(`${baseUrl}/api/bills`, {
      headers: { Authorization: `Bearer ${tenantToken}` },
    });
    assert.equal(billsRes.status, 200);
    const { bills } = await billsRes.json();
    const targetBill = bills.find((b) => b.balance_due > 0);
    assert.ok(targetBill, 'Expected demo tenant to have an unpaid/overdue bill');

    const checkoutRes = await fetch(`${baseUrl}/api/payments/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tenantToken}`,
      },
      body: JSON.stringify({ bill_id: targetBill.id }),
    });
    assert.equal(checkoutRes.status, 201);
    const checkout = await checkoutRes.json();
    assert.ok(checkout.externalId);
    assert.ok(checkout.sandboxToken);

    // Reject forged webhook with wrong signature (401)
    const badWebhook = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-boardtrack-signature': 'forged-signature',
      },
      body: JSON.stringify({ external_id: checkout.externalId, status: 'PAID' }),
    });
    assert.equal(badWebhook.status, 401);

    // Accept valid signed webhook (200)
    const okWebhook = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-boardtrack-signature': checkout.sandboxToken,
      },
      body: JSON.stringify({
        external_id: checkout.externalId,
        status: 'PAID',
        channel: 'GCASH',
      }),
    });
    assert.equal(okWebhook.status, 200);
    const webhookData = await okWebhook.json();
    assert.equal(webhookData.status, 'paid');
    assert.match(webhookData.receiptNo, /^OR-/);
  });

  test('Houses include image_url & inquiry_count, and booking approval sends email notification', async () => {
    const housesRes = await fetch(`${baseUrl}/api/houses`);
    const { houses } = await housesRes.json();
    const firstHouse = houses[0];
    assert.ok(firstHouse.image_url.startsWith('/images/houses/'));
    assert.equal(typeof firstHouse.inquiry_count, 'number');

    // Find a pending booking owned by demo landlord
    const bkRes = await fetch(`${baseUrl}/api/bookings`, {
      headers: { Authorization: `Bearer ${landlordToken}` },
    });
    const { bookings } = await bkRes.json();
    const pending = bookings.find((b) => b.status === 'pending');
    if (pending) {
      const approveRes = await fetch(`${baseUrl}/api/bookings/${pending.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${landlordToken}`,
        },
        body: JSON.stringify({ status: 'approved' }),
      });
      assert.equal(approveRes.status, 200);
      const approveData = await approveRes.json();
      assert.equal(approveData.booking.status, 'approved');
      assert.equal(approveData.emailNotification.sent, true);
      assert.equal(approveData.emailNotification.provider, 'sandbox-outbox');
    }
  });

  test('Tenant <-> Landlord chat threads and message sending work', async () => {
    const housesRes = await fetch(`${baseUrl}/api/houses`);
    const { houses } = await housesRes.json();
    const house = houses[0];

    const sendRes = await fetch(`${baseUrl}/api/chat/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tenantToken}`,
      },
      body: JSON.stringify({
        boarding_house_id: house.id,
        message: 'Hi! Is Free Wi-Fi included?',
      }),
    });
    assert.equal(sendRes.status, 201);
    const { message } = await sendRes.json();
    assert.equal(message.message, 'Hi! Is Free Wi-Fi included?');

    const threadsRes = await fetch(`${baseUrl}/api/chat/threads`, {
      headers: { Authorization: `Bearer ${tenantToken}` },
    });
    assert.equal(threadsRes.status, 200);
    const { threads } = await threadsRes.json();
    assert.ok(threads.length >= 1);
  });

  test('Landlord monthly report ranks most occupied and most inquired houses', async () => {
    const repRes = await fetch(`${baseUrl}/api/reports/landlord?month=2026-08`, {
      headers: { Authorization: `Bearer ${landlordToken}` },
    });
    assert.equal(repRes.status, 200);
    const { report } = await repRes.json();
    assert.equal(report.month, '2026-08');
    assert.ok(report.properties.length >= 1);
    assert.ok(report.highlights.mostOccupied);
    assert.ok(report.highlights.mostInquired);

    const csvRes = await fetch(`${baseUrl}/api/reports/landlord/csv?month=2026-08`, {
      headers: { Authorization: `Bearer ${landlordToken}` },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.match(csvText, /^Boarding House,Campus,City/);
  });
});
