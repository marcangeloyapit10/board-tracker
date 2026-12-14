import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearGeoCache,
  computeHaversineKm,
  geocodeAddress,
  getRouteToCampus,
  reverseGeocode,
} from '../src/services/geoService.js';

describe('geoService (mocked external Nominatim & OSRM APIs)', () => {
  beforeEach(() => {
    clearGeoCache();
  });

  afterEach(() => {
    mock.restoreAll();
  });

  test('computeHaversineKm: positive, boundary (same point = 0), and distance check', () => {
    assert.equal(computeHaversineKm(16.0265, 120.2286, 16.0265, 120.2286), 0);
    const km = computeHaversineKm(16.0251, 120.2312, 16.0265, 120.2286);
    assert.ok(km > 0 && km < 1);
  });

  test('geocodeAddress resolves mocked Nominatim results and caches subsequent lookup', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => ({
      ok: true,
      json: async () => [
        { display_name: 'Alvear Street, Lingayen, Pangasinan', lat: '16.0251', lon: '120.2312' },
      ],
    }));

    const results = await geocodeAddress('Alvear St');
    assert.equal(results.length, 1);
    assert.equal(results[0].lat, 16.0251);

    // Second call hits cache -> fetch call count stays 1
    await geocodeAddress('Alvear St');
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  test('geocodeAddress rejects when external API fails or query is too short', async () => {
    await assert.rejects(geocodeAddress('ab'), /at least 3 characters/);

    mock.method(globalThis, 'fetch', async () => ({
      ok: false,
      status: 503,
    }));
    await assert.rejects(geocodeAddress('Lingayen Plaza'), /returned status 503/);
  });

  test('getRouteToCampus resolves live OSRM route and falls back gracefully when OSRM rejects', async () => {
    mock.method(globalThis, 'fetch', async () => ({
      ok: true,
      json: async () => ({
        routes: [
          {
            distance: 850,
            duration: 600,
            geometry: {
              coordinates: [
                [120.2312, 16.0251],
                [120.2286, 16.0265],
              ],
            },
          },
        ],
      }),
    }));

    const live = await getRouteToCampus({
      lat: 16.0251,
      lng: 120.2312,
      campus: 'PSU Lingayen',
    });
    assert.equal(live.distanceKm, 0.85);
    assert.equal(live.walkMinutes, 11);
    assert.equal(live.source, 'osrm-live');
    assert.deepEqual(live.coordinates, [
      [16.0251, 120.2312],
      [16.0265, 120.2286],
    ]);

    clearGeoCache();
    mock.restoreAll();
    mock.method(globalThis, 'fetch', async () => {
      throw new Error('Network timeout');
    });

    const fallback = await getRouteToCampus({
      lat: 16.0251,
      lng: 120.2312,
      campus: 'PSU Lingayen',
    });
    assert.equal(fallback.source, 'haversine-fallback');
    assert.ok(fallback.warning.includes('unreachable'));
    assert.equal(fallback.coordinates.length, 2);

    await assert.rejects(
      getRouteToCampus({ lat: 999, lng: 120, campus: 'PSU Lingayen' }),
      /Valid latitude/
    );
  });

  test('reverseGeocode resolves street, barangay, city and rejects invalid coords', async () => {
    mock.method(globalThis, 'fetch', async () => ({
      ok: true,
      json: async () => ({
        display_name: '24 Alvear St, Poblacion, Lingayen, Pangasinan',
        address: {
          house_number: '24',
          road: 'Alvear St',
          suburb: 'Poblacion',
          city: 'Lingayen',
        },
      }),
    }));

    const loc = await reverseGeocode(16.0255, 120.2295);
    assert.equal(loc.street, '24 Alvear St');
    assert.equal(loc.barangay, 'Poblacion');
    assert.equal(loc.city, 'Lingayen');

    await assert.rejects(reverseGeocode('bad', 120), /Valid latitude/);
  });
});
