const state = {
  token: localStorage.getItem('bt_token') || '',
  user: null,
  houses: [],
  campuses: {},
  map: null,
  markersLayer: null,
  routeLayer: null,
  pickerMap: null,
  pickerMarker: null,
  activeChat: null,
  activeTab: 'finder',
};

const phpFormatter = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatPhp(val) {
  return `₱${phpFormatter.format(Number(val || 0))}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const res = await fetch(path, { ...options, headers });
  if (res.status === 204) return null;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

function showGlobalAlert(message, type = 'success') {
  const box = document.getElementById('global-alert');
  box.textContent = message;
  box.className = `alert ${type === 'error' ? 'alert-error' : 'alert-success'}`;
  box.classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function hideGlobalAlert() {
  document.getElementById('global-alert').classList.add('hidden');
}

function statusChip(status) {
  const s = String(status || '').toLowerCase();
  let cls = 'chip';
  if (['paid', 'active', 'available', 'approved'].includes(s)) cls += ' chip-primary';
  else if (['partial', 'pending'].includes(s)) cls += ' chip-accent';
  else if (['overdue', 'rejected', 'failed', 'occupied'].includes(s)) cls += ' chip-danger';
  else cls += ' chip-info';
  return `<span class="${cls}">${escapeHtml(s)}</span>`;
}

// Modal helpers
function openModal(id) {
  document.getElementById(id).classList.add('open');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
});

function openPhotoPreview(src, caption = 'Photo Preview') {
  const img = document.getElementById('photo-preview-img');
  const title = document.getElementById('photo-preview-title');
  const cap = document.getElementById('photo-preview-caption');
  if (!img) return;
  img.src = src;
  img.alt = caption;
  title.textContent = caption;
  cap.textContent = caption;
  openModal('photo-preview-modal');
}

document.addEventListener('click', (e) => {
  const previewTarget = e.target.closest('[data-preview-img]');
  if (previewTarget) {
    openPhotoPreview(previewTarget.getAttribute('src'), previewTarget.dataset.previewCaption || 'Photo Preview');
    return;
  }
  if (e.target.classList?.contains('modal-backdrop') && e.target.id === 'photo-preview-modal') {
    closeModal('photo-preview-modal');
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeModal('photo-preview-modal');
  }
});

window.openAuthModal = () => {
  document.getElementById('auth-error').classList.add('hidden');
  openModal('auth-modal');
};

function renderAmenityChips(amenities = [], limit = 6) {
  return amenities
    .slice(0, limit)
    .map((a) => {
      const lower = String(a).toLowerCase();
      const isWifi = lower.includes('wi-fi') || lower.includes('wifi');
      const label = isWifi ? `★ ${a}` : a;
      return `<span class="chip ${isWifi ? 'chip-wifi' : 'chip-primary'}">${escapeHtml(label)}</span>`;
    })
    .join('');
}

// Navigation Tabs
function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
  });

  if (tabName === 'finder' && state.map) {
    setTimeout(() => state.map.invalidateSize(), 120);
  }
  if (tabName === 'rent') loadTenantPortal();
  if (tabName === 'chat') loadChatTab();
  if (tabName === 'landlord') loadLandlordPortal();
}

document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Auth UI & Session
function updateAuthUI() {
  const pill = document.getElementById('auth-user-pill');
  const openBtn = document.getElementById('btn-open-auth');
  const logoutBtn = document.getElementById('btn-logout');

  if (state.user) {
    pill.textContent = `${state.user.full_name} (${state.user.role})`;
    pill.classList.remove('hidden');
    openBtn.classList.add('hidden');
    logoutBtn.classList.remove('hidden');
  } else {
    pill.classList.add('hidden');
    openBtn.classList.remove('hidden');
    logoutBtn.classList.add('hidden');
  }
}

async function restoreSession() {
  if (!state.token) {
    updateAuthUI();
    return;
  }
  try {
    const data = await apiFetch('/api/auth/me');
    state.user = data.user;
  } catch {
    state.token = '';
    state.user = null;
    localStorage.removeItem('bt_token');
  }
  updateAuthUI();
}

document.getElementById('btn-open-auth').addEventListener('click', window.openAuthModal);
document.getElementById('btn-logout').addEventListener('click', () => {
  state.token = '';
  state.user = null;
  localStorage.removeItem('bt_token');
  updateAuthUI();
  showGlobalAlert('Signed out successfully.');
  if (state.activeTab === 'rent') loadTenantPortal();
  if (state.activeTab === 'landlord') loadLandlordPortal();
});

document.getElementById('auth-tab-login').addEventListener('click', () => {
  document.getElementById('login-form').classList.remove('hidden');
  document.getElementById('register-form').classList.add('hidden');
  document.getElementById('auth-tab-login').className = 'btn btn-primary btn-sm';
  document.getElementById('auth-tab-register').className = 'btn btn-secondary btn-sm';
});

document.getElementById('auth-tab-register').addEventListener('click', () => {
  document.getElementById('login-form').classList.add('hidden');
  document.getElementById('register-form').classList.remove('hidden');
  document.getElementById('auth-tab-login').className = 'btn btn-secondary btn-sm';
  document.getElementById('auth-tab-register').className = 'btn btn-primary btn-sm';
});

document.getElementById('btn-demo-tenant').addEventListener('click', () => {
  document.getElementById('login-email').value = 'tenant.demo@psu-student.test';
  document.getElementById('login-password').value = 'StudentPass123!';
});

document.getElementById('btn-demo-landlord').addEventListener('click', () => {
  document.getElementById('login-email').value = 'landlord.demo@psu-landlord.test';
  document.getElementById('login-password').value = 'LandlordPass123!';
});

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errBox = document.getElementById('auth-error');
  errBox.classList.add('hidden');
  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('login-email').value,
        password: document.getElementById('login-password').value,
      }),
    });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('bt_token', data.token);
    updateAuthUI();
    closeModal('auth-modal');
    showGlobalAlert(`Welcome back, ${data.user.full_name}!`);
    if (data.user.role === 'landlord') switchTab('landlord');
    else if (state.activeTab === 'rent') loadTenantPortal();
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
});

document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errBox = document.getElementById('auth-error');
  errBox.classList.add('hidden');
  try {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: document.getElementById('reg-name').value,
        role: document.getElementById('reg-role').value,
        email: document.getElementById('reg-email').value,
        phone: document.getElementById('reg-phone').value,
        campus: document.getElementById('reg-campus').value,
        password: document.getElementById('reg-password').value,
      }),
    });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('bt_token', data.token);
    updateAuthUI();
    closeModal('auth-modal');
    showGlobalAlert(`Account created for ${data.user.full_name} (${data.user.role})!`);
    if (data.user.role === 'landlord') switchTab('landlord');
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
});

// Leaflet Map Setup
function createBaseTileLayers() {
  const osm = window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
    referrerPolicy: 'origin',
  });
  const esri = window.L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    {
      attribution: 'Tiles &copy; Esri',
      maxZoom: 19,
    }
  );
  return { osm, esri };
}

function initMap() {
  if (typeof window.L === 'undefined' || state.map) return;
  state.map = window.L.map('map').setView([16.0265, 120.2286], 12);
  const layers = createBaseTileLayers();
  layers.osm.addTo(state.map);
  window.L.control
    .layers({
      OpenStreetMap: layers.osm,
      'Esri Street': layers.esri,
    })
    .addTo(state.map);

  state.routeLayer = window.L.layerGroup().addTo(state.map);
  state.markersLayer = window.L.layerGroup().addTo(state.map);
}

function renderMapMarkers() {
  if (!state.map || !state.markersLayer) return;
  state.markersLayer.clearLayers();

  Object.entries(state.campuses).forEach(([name, coord]) => {
    const marker = window.L.circleMarker([coord.lat, coord.lng], {
      radius: 9,
      color: '#92400e',
      fillColor: '#f59e0b',
      fillOpacity: 0.95,
      weight: 2,
    });
    marker.bindPopup(`<strong>${escapeHtml(name)}</strong><br/>Campus Hub (${escapeHtml(coord.city)})`);
    marker.addTo(state.markersLayer);
  });

  state.houses.forEach((h) => {
    const marker = window.L.circleMarker([h.lat, h.lng], {
      radius: 7,
      color: '#14532d',
      fillColor: '#22c55e',
      fillOpacity: 0.9,
      weight: 2,
    });
    marker.bindPopup(
      `<strong>${escapeHtml(h.name)}</strong><br/>${escapeHtml(h.address)}<br/>` +
        `Starts at ${h.min_rent ? formatPhp(h.min_rent) : 'N/A'}/mo · ${h.available_beds} bed(s)`
    );
    marker.addTo(state.markersLayer);
  });

  if (state.houses.length > 0) {
    const first = state.houses[0];
    state.map.setView([first.lat, first.lng], 14);
  }
}

async function checkOsrmRoute(house) {
  const badge = document.getElementById('route-badge');
  const info = document.getElementById('route-info');
  badge.textContent = 'Calculating OSRM route...';
  if (state.routeLayer) state.routeLayer.clearLayers();
  if (state.map) state.map.setView([house.lat, house.lng], 15);

  try {
    const params = new URLSearchParams({
      lat: house.lat,
      lng: house.lng,
      campus: house.nearest_campus,
    });
    const data = await apiFetch(`/api/geo/distance?${params}`);
    const r = data.route;
    badge.textContent = `${r.distanceKm} km · ${r.walkMinutes} min walk`;
    info.innerHTML = `<strong>${escapeHtml(house.name)}</strong> → <strong>${escapeHtml(
      r.campus
    )}</strong>: ${r.distanceKm} km (~${r.walkMinutes} min walk / ~${r.tricycleMinutes} min tricycle) · <em>${escapeHtml(
      r.source
    )}</em>${r.warning ? `<br/><span style="color:#b45309;">${escapeHtml(r.warning)}</span>` : ''}`;

    const cardDistChip = document.querySelector(`[data-house-distance="${house.id}"]`);
    if (cardDistChip) {
      cardDistChip.textContent = `${r.distanceKm} km (${r.walkMinutes}m walk)`;
    }

    if (state.map && state.routeLayer && Array.isArray(r.coordinates) && r.coordinates.length >= 2) {
      const polyline = window.L.polyline(r.coordinates, {
        color: '#1d4ed8',
        weight: 4,
        opacity: 0.85,
        dashArray: r.source === 'haversine-fallback' ? '6 6' : null,
      }).addTo(state.routeLayer);
      state.map.fitBounds(polyline.getBounds(), { padding: [36, 36], maxZoom: 16 });
    }
  } catch (err) {
    badge.textContent = 'Route error';
    info.textContent = err.message;
  }
}

// Finder Tab
async function loadHouses() {
  const loadingEl = document.getElementById('houses-loading');
  const gridEl = document.getElementById('houses-grid');
  const countEl = document.getElementById('finder-count');

  const params = new URLSearchParams();
  const campus = document.getElementById('filter-campus').value;
  const policy = document.getElementById('filter-policy').value;
  const roomType = document.getElementById('filter-room-type').value;
  const maxRent = document.getElementById('filter-max-rent').value;
  const search = document.getElementById('filter-search').value.trim();

  if (campus !== 'ALL') params.set('campus', campus);
  if (policy !== 'ALL') params.set('policy', policy);
  if (roomType !== 'ALL') params.set('roomType', roomType);
  if (maxRent) params.set('maxRent', maxRent);
  if (search) params.set('search', search);

  try {
    const data = await apiFetch(`/api/houses?${params}`);
    state.houses = data.houses;
    state.campuses = data.campuses;
    loadingEl.classList.add('hidden');
    gridEl.classList.remove('hidden');
    countEl.textContent = `${data.houses.length} listing(s)`;

    if (data.houses.length === 0) {
      gridEl.innerHTML =
        '<div class="empty-state" style="grid-column:1/-1;">No boarding houses match your current filters.</div>';
    } else {
      gridEl.innerHTML = data.houses
        .map(
          (h) => `
          <article class="house-card">
            <div>
              <img class="house-thumb" src="${escapeHtml(h.image_url)}" alt="${escapeHtml(h.name)} photo" loading="lazy" data-preview-img="1" data-preview-caption="${escapeHtml(h.name)}" title="Tap to preview photo" />
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem;">
                <h3 class="house-title">${escapeHtml(h.name)}</h3>
                <span class="chip chip-primary">${h.min_rent ? `${formatPhp(h.min_rent)}/mo` : 'Call'}</span>
              </div>
              <div class="muted" style="font-size:0.84rem;">${escapeHtml(h.address)}, Brgy. ${escapeHtml(
                h.barangay
              )}, ${escapeHtml(h.city)}</div>
              <div class="house-meta">
                <span class="chip chip-accent">${escapeHtml(h.nearest_campus)}</span>
                <span class="chip" data-house-distance="${h.id}">${h.distance_km} km (${h.walk_minutes}m walk)</span>
                <span class="chip">${escapeHtml(h.gender_policy)}</span>
                <span class="chip ${h.available_beds > 0 ? 'chip-primary' : 'chip-danger'}">${
                  h.available_beds
                } bed(s) left</span>
                <span class="chip chip-info">${h.inquiry_count} inquiries</span>
              </div>
              <div class="house-meta" style="margin-top:0.5rem;">
                ${renderAmenityChips(h.amenities, 5)}
              </div>
              <div style="margin-top:0.55rem; padding-top:0.45rem; border-top:1px dashed var(--border); font-size:0.8rem;">
                <strong style="display:block; margin-bottom:0.25rem; color:var(--text-muted);">Rooms to Inquire:</strong>
                ${
                  (h.rooms || []).length === 0
                    ? '<span class="muted">No rooms listed yet</span>'
                    : h.rooms
                        .slice(0, 3)
                        .map((r) => {
                          const free = Math.max(0, r.capacity - r.occupied_beds);
                          return `<div style="display:flex; justify-content:space-between; gap:0.4rem;">
                            <span>Rm ${escapeHtml(r.room_number)} (${escapeHtml(r.room_type)})</span>
                            <span><strong>${formatPhp(r.monthly_rent)}/mo</strong> · ${free} free</span>
                          </div>`;
                        })
                        .join('')
                }
              </div>
            </div>
            <div class="row-actions" style="border-top:1px solid var(--border); padding-top:0.65rem;">
              <button type="button" class="btn btn-primary btn-sm" data-view-house="${h.id}">View Rooms &amp; Book</button>
              <button type="button" class="btn btn-secondary btn-sm" data-route-house="${h.id}">Check OSRM Route</button>
              <button type="button" class="btn btn-secondary btn-sm" data-chat-house="${h.id}">Chat Landlord</button>
            </div>
          </article>
        `
        )
        .join('');

      gridEl.querySelectorAll('[data-view-house]').forEach((btn) => {
        btn.addEventListener('click', () => openHouseModal(Number(btn.dataset.viewHouse)));
      });
      gridEl.querySelectorAll('[data-route-house]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const house = state.houses.find((x) => x.id === Number(btn.dataset.routeHouse));
          if (house) checkOsrmRoute(house);
        });
      });
      gridEl.querySelectorAll('[data-chat-house]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const house = state.houses.find((x) => x.id === Number(btn.dataset.chatHouse));
          if (house) openChatWith(house.id, house.landlord_id, house.name, house.landlord_name);
        });
      });
    }

    renderMapMarkers();
  } catch (err) {
    loadingEl.textContent = err.message;
  }
}

['filter-campus', 'filter-policy', 'filter-room-type', 'filter-max-rent', 'filter-search'].forEach(
  (id) => {
    document.getElementById(id).addEventListener('input', loadHouses);
  }
);

document.getElementById('btn-reset-filters').addEventListener('click', () => {
  document.getElementById('filter-campus').value = 'ALL';
  document.getElementById('filter-policy').value = 'ALL';
  document.getElementById('filter-room-type').value = 'ALL';
  document.getElementById('filter-max-rent').value = '';
  document.getElementById('filter-search').value = '';
  document.getElementById('geo-query').value = '';
  document.getElementById('geo-status').textContent = '';
  if (state.routeLayer) state.routeLayer.clearLayers();
  document.getElementById('route-badge').textContent = 'Click a house for OSRM route';
  document.getElementById('route-info').textContent =
    'Gold pins show PSU campuses. Green pins show available boarding houses.';
  loadHouses();
});

document.getElementById('btn-geo-search').addEventListener('click', async () => {
  const q = document.getElementById('geo-query').value.trim();
  const statusEl = document.getElementById('geo-status');
  if (q.length < 3) {
    statusEl.textContent = 'Enter at least 3 characters to geocode.';
    return;
  }
  statusEl.textContent = 'Searching OpenStreetMap Nominatim...';
  try {
    const data = await apiFetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
    if (!data.results || data.results.length === 0) {
      statusEl.textContent = 'No Pangasinan match found.';
      return;
    }
    const top = data.results[0];
    statusEl.textContent = `Centered on: ${top.displayName.slice(0, 60)}...`;
    if (state.map) {
      state.map.setView([top.lat, top.lng], 15);
      window.L.popup()
        .setLatLng([top.lat, top.lng])
        .setContent(`<strong>Nominatim Match</strong><br/>${escapeHtml(top.displayName)}`)
        .openOn(state.map);
    }
  } catch (err) {
    statusEl.textContent = err.message;
  }
});

// House Details & Booking Modal
async function openHouseModal(houseId) {
  const body = document.getElementById('house-modal-body');
  body.innerHTML = '<div class="muted">Loading rooms...</div>';
  openModal('house-modal');

  try {
    const data = await apiFetch(`/api/houses/${houseId}`);
    const h = data.house;
    document.getElementById('house-modal-title').textContent = h.name;

    body.innerHTML = `
      <img class="house-hero-img" src="${escapeHtml(h.image_url)}" alt="${escapeHtml(h.name)} photo" data-preview-img="1" data-preview-caption="${escapeHtml(h.name)}" title="Tap to preview photo" />
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
          <div><strong>Address:</strong> ${escapeHtml(h.address)}, Brgy. ${escapeHtml(h.barangay)}, ${escapeHtml(h.city)}</div>
          <span class="chip chip-info">${h.inquiry_count} inquiries</span>
        </div>
        <div class="muted">Landlord: ${escapeHtml(h.landlord_name)} (${escapeHtml(h.landlord_phone)}) · Curfew: ${escapeHtml(h.curfew)}</div>
        <div class="muted" style="margin-top:0.25rem;">Rules: ${escapeHtml(h.house_rules || 'Standard dormitory rules apply.')}</div>
        <div style="margin-top:0.6rem;">
          <strong style="font-size:0.85rem; display:block; margin-bottom:0.35rem;">Featured Amenities</strong>
          <div class="house-meta" style="margin-top:0;">${renderAmenityChips(h.amenities, 10)}</div>
        </div>
        <div style="margin-top:0.65rem;">
          <button type="button" class="btn btn-secondary btn-sm" id="modal-chat-landlord">Chat with ${escapeHtml(h.landlord_name)}</button>
        </div>
      </div>

      <div id="booking-feedback" class="alert hidden"></div>

      <div class="stack">
        ${
          h.rooms.length === 0
            ? '<div class="empty-state">No rooms listed yet for this boarding house.</div>'
            : h.rooms
                .map((r) => {
                  const freeBeds = Math.max(0, r.capacity - r.occupied_beds);
                  const canBook = r.status !== 'maintenance' && freeBeds > 0;
                  const roomImg = `/images/rooms/${String(r.room_type || 'bedspace').toLowerCase()}.svg`;
                  return `
                  <div class="card" style="background:var(--surface-muted);">
                    <div style="display:grid; grid-template-columns:130px 1fr; gap:0.75rem; align-items:start;">
                      <img class="room-thumb" src="${escapeHtml(roomImg)}" alt="${escapeHtml(r.room_type)} room layout" data-preview-img="1" data-preview-caption="${escapeHtml(h.name)} — Room ${escapeHtml(r.room_number)} (${escapeHtml(r.room_type)})" title="Tap to preview room" />
                      <div>
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem;">
                          <strong>Room ${escapeHtml(r.room_number)} · ${escapeHtml(r.room_type)}</strong>
                          <div style="display:flex; flex-wrap:wrap; gap:0.3rem;">
                            ${statusChip(r.status)}
                            <span class="chip chip-info">${Number(r.inquiry_count || 0)} inquiries</span>
                            <span class="chip chip-primary">${formatPhp(r.monthly_rent)}/mo + ${formatPhp(r.utilities_fee)} utils</span>
                          </div>
                        </div>
                        <div class="muted" style="font-size:0.85rem; margin:0.35rem 0;">
                          Beds: ${r.occupied_beds}/${r.capacity} occupied (${freeBeds} free) · ${escapeHtml(r.description)}
                        </div>
                        <button type="button" class="btn btn-secondary btn-sm" data-inquire-chat-room="${escapeHtml(r.room_number)}" data-inquire-chat-type="${escapeHtml(r.room_type)}" data-inquire-chat-rent="${r.monthly_rent}">
                          Chat About Room ${escapeHtml(r.room_number)}
                        </button>
                      </div>
                    </div>
                    ${
                      canBook
                        ? `
                        <form class="book-room-form" data-room-id="${r.id}" style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:flex-end; margin-top:0.6rem; border-top:1px solid var(--border); padding-top:0.6rem;">
                          <div class="field" style="min-width:150px;">
                            <label>Move-in Date</label>
                            <input type="date" name="move_in_date" required value="2026-12-15" />
                          </div>
                          <div class="field" style="flex:1; min-width:160px;">
                            <label>Notes (optional)</label>
                            <input type="text" name="notes" placeholder="e.g. BSIT IV student" />
                          </div>
                          <button type="submit" class="btn btn-primary btn-sm">Request Room Booking</button>
                        </form>
                      `
                        : '<div class="muted" style="font-size:0.82rem; margin-top:0.4rem;">Currently unavailable for booking.</div>'
                    }
                  </div>
                `;
                })
                .join('')
        }
      </div>
    `;

    document.getElementById('modal-chat-landlord')?.addEventListener('click', () => {
      closeModal('house-modal');
      openChatWith(h.id, h.landlord_id, h.name, h.landlord_name);
    });

    body.querySelectorAll('[data-inquire-chat-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rm = btn.dataset.inquireChatRoom;
        const type = btn.dataset.inquireChatType;
        const rent = formatPhp(btn.dataset.inquireChatRent);
        closeModal('house-modal');
        openChatWith(h.id, h.landlord_id, h.name, h.landlord_name);
        setTimeout(() => {
          const input = document.getElementById('chat-input');
          if (input) {
            input.value = `Hi! I'd like to inquire about Room ${rm} (${type}, ${rent}/mo). Is it still available?`;
            input.focus();
          }
        }, 250);
      });
    });

    body.querySelectorAll('.book-room-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fb = document.getElementById('booking-feedback');
        fb.classList.add('hidden');

        if (!state.user) {
          closeModal('house-modal');
          window.openAuthModal();
          showGlobalAlert('Please sign in as a Tenant to request a room booking.', 'error');
          return;
        }
        if (state.user.role !== 'tenant') {
          fb.textContent = 'Only Tenant accounts can submit room booking requests.';
          fb.className = 'alert alert-error';
          fb.classList.remove('hidden');
          return;
        }

        const roomId = Number(form.dataset.roomId);
        const moveInDate = form.querySelector('[name="move_in_date"]').value;
        const notes = form.querySelector('[name="notes"]').value;

        try {
          await apiFetch('/api/bookings', {
            method: 'POST',
            body: JSON.stringify({ room_id: roomId, move_in_date: moveInDate, notes }),
          });
          fb.textContent = 'Booking request submitted! Track its approval in "My Rent & Bills".';
          fb.className = 'alert alert-success';
          fb.classList.remove('hidden');
        } catch (err) {
          fb.textContent = err.message;
          fb.className = 'alert alert-error';
          fb.classList.remove('hidden');
        }
      });
    });
  } catch (err) {
    body.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

// Tenant Portal
async function loadTenantPortal() {
  const guestEl = document.getElementById('rent-guest-prompt');
  const contentEl = document.getElementById('rent-content');
  const csvBtn = document.getElementById('btn-export-csv-tenant');

  try {
    const gw = await apiFetch('/api/payments/online/status');
    document.getElementById('payment-mode-banner').innerHTML = `<strong>${escapeHtml(
      gw.provider
    )}:</strong> ${escapeHtml(gw.message)}`;
  } catch {
    // ignore banner error
  }

  if (!state.user || state.user.role !== 'tenant') {
    guestEl.classList.remove('hidden');
    contentEl.classList.add('hidden');
    csvBtn.classList.add('hidden');
    return;
  }

  guestEl.classList.add('hidden');
  contentEl.classList.remove('hidden');
  csvBtn.classList.remove('hidden');

  initLandlordPickerMap();
  setTimeout(() => {
    if (state.pickerMap) state.pickerMap.invalidateSize();
  }, 150);

  try {
    const [billsData, bookingsData, paymentsData, emailsData] = await Promise.all([
      apiFetch('/api/bills'),
      apiFetch('/api/bookings'),
      apiFetch('/api/payments'),
      apiFetch('/api/bookings/emails'),
    ]);

    const s = billsData.summary;
    document.getElementById('tenant-stats').innerHTML = `
      <div class="stat-card"><div class="stat-label">Total Billed</div><div class="stat-value">${formatPhp(s.totalBilled)}</div></div>
      <div class="stat-card"><div class="stat-label">Total Paid</div><div class="stat-value" style="color:var(--primary);">${formatPhp(s.totalCollected)}</div></div>
      <div class="stat-card"><div class="stat-label">You Owe Now</div><div class="stat-value" style="color:var(--danger);">${formatPhp(s.totalOutstanding)}</div></div>
      <div class="stat-card"><div class="stat-label">Overdue Bills</div><div class="stat-value">${s.counts.overdue}</div></div>
    `;

    const billsBody = document.getElementById('tenant-bills-body');
    billsBody.innerHTML =
      billsData.bills.length === 0
        ? '<tr><td colspan="9" class="muted">No monthly rent bills issued yet.</td></tr>'
        : billsData.bills
            .map(
              (b) => `
          <tr>
            <td><strong>${escapeHtml(b.billing_month)}</strong></td>
            <td>${escapeHtml(b.house_name)} (Rm ${escapeHtml(b.room_number)})</td>
            <td>${escapeHtml(b.due_date)}</td>
            <td>${formatPhp(Number(b.base_rent) + Number(b.utilities_fee))}</td>
            <td>${formatPhp(b.penalty)}</td>
            <td>${formatPhp(b.amount_paid)}</td>
            <td><strong>${formatPhp(b.balance_due)}</strong></td>
            <td>${statusChip(b.status)}</td>
            <td>
              ${
                b.balance_due > 0
                  ? `<button type="button" class="btn btn-primary btn-sm" data-pay-bill="${b.id}">Pay ${formatPhp(
                      b.balance_due
                    )} online</button>`
                  : '<span class="muted">Settled</span>'
              }
            </td>
          </tr>
        `
            )
            .join('');

    billsBody.querySelectorAll('[data-pay-bill]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = 'Starting checkout...';
        try {
          const checkout = await apiFetch('/api/payments/checkout', {
            method: 'POST',
            body: JSON.stringify({ bill_id: Number(btn.dataset.payBill) }),
          });
          window.location.href = checkout.checkoutUrl;
        } catch (err) {
          showGlobalAlert(err.message, 'error');
          btn.disabled = false;
          btn.textContent = 'Pay online';
        }
      });
    });

    const bookingsBody = document.getElementById('tenant-bookings-body');
    bookingsBody.innerHTML =
      bookingsData.bookings.length === 0
        ? '<tr><td colspan="4" class="muted">No bookings yet. Browse boarding houses to apply!</td></tr>'
        : bookingsData.bookings
            .map(
              (bk) => `
          <tr>
            <td>${escapeHtml(bk.house_name)}</td>
            <td>Rm ${escapeHtml(bk.room_number)} (${escapeHtml(bk.room_type)})</td>
            <td>${escapeHtml(bk.move_in_date)}</td>
            <td>${statusChip(bk.status)}</td>
          </tr>
        `
            )
            .join('');

    const paymentsBody = document.getElementById('tenant-payments-body');
    paymentsBody.innerHTML =
      paymentsData.payments.length === 0
        ? '<tr><td colspan="5" class="muted">No receipts yet.</td></tr>'
        : paymentsData.payments
            .map(
              (p) => `
          <tr>
            <td><strong>${escapeHtml(p.receipt_no || 'Pending')}</strong></td>
            <td>${escapeHtml(p.billing_month)}</td>
            <td>${escapeHtml(p.channel || p.method)}</td>
            <td>${formatPhp(p.amount)}</td>
            <td>${statusChip(p.status)}</td>
          </tr>
        `
            )
            .join('');

    const emailsBody = document.getElementById('tenant-emails-body');
    emailsBody.innerHTML =
      emailsData.emails.length === 0
        ? '<tr><td colspan="4" class="muted">No booking approval emails yet.</td></tr>'
        : emailsData.emails
            .map(
              (em) => `
          <tr>
            <td><strong>${escapeHtml(em.subject)}</strong></td>
            <td>${escapeHtml(em.provider)}</td>
            <td>${statusChip(em.status === 'sent' ? 'paid' : 'failed')}</td>
            <td>${escapeHtml(em.created_at)}</td>
          </tr>
        `
            )
            .join('');
  } catch (err) {
    showGlobalAlert(err.message, 'error');
  }
}

document.getElementById('btn-export-csv-tenant').addEventListener('click', () => {
  if (state.token) {
    window.location.href = `/api/bills/export/csv?token=${encodeURIComponent(state.token)}`;
  }
});

// Landlord Portal
async function loadLandlordPortal() {
  const guestEl = document.getElementById('landlord-guest-prompt');
  const contentEl = document.getElementById('landlord-content');
  const csvBtn = document.getElementById('btn-export-csv-landlord');

  if (!state.user || state.user.role !== 'landlord') {
    guestEl.classList.remove('hidden');
    contentEl.classList.add('hidden');
    csvBtn.classList.add('hidden');
    return;
  }

  guestEl.classList.add('hidden');
  contentEl.classList.remove('hidden');
  csvBtn.classList.remove('hidden');

  initLandlordPickerMap();
  setTimeout(() => {
    if (state.pickerMap) state.pickerMap.invalidateSize();
  }, 150);

  try {
    const [housesData, bookingsData, billsData] = await Promise.all([
      apiFetch('/api/houses/mine'),
      apiFetch('/api/bookings'),
      apiFetch('/api/bills'),
    ]);

    const s = billsData.summary;
    document.getElementById('landlord-stats').innerHTML = `
      <div class="stat-card"><div class="stat-label">Listed Houses</div><div class="stat-value">${housesData.houses.length}</div></div>
      <div class="stat-card"><div class="stat-label">Bookings</div><div class="stat-value">${bookingsData.bookings.length}</div></div>
      <div class="stat-card"><div class="stat-label">Collected Rent</div><div class="stat-value" style="color:var(--primary);">${formatPhp(s.totalCollected)}</div></div>
      <div class="stat-card"><div class="stat-label">Outstanding</div><div class="stat-value" style="color:var(--danger);">${formatPhp(s.totalOutstanding)}</div></div>
    `;

    // Houses & Rooms list
    const housesList = document.getElementById('landlord-houses-list');
    housesList.innerHTML =
      housesData.houses.length === 0
        ? '<div class="empty-state">No boarding houses listed yet. Add one on the left!</div>'
        : housesData.houses
            .map(
              (h) => `
          <div class="card" style="background:var(--surface-muted);">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem;">
              <div>
                <strong>${escapeHtml(h.name)}</strong>
                <div class="muted" style="font-size:0.82rem;">${escapeHtml(h.address)} · ${escapeHtml(h.nearest_campus)}</div>
              </div>
              <div class="row-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-add-room="${h.id}">+ Room</button>
                <button type="button" class="btn btn-secondary btn-sm" data-edit-house="${h.id}">Edit</button>
                <button type="button" class="btn btn-danger btn-sm" data-delete-house="${h.id}">Delete</button>
              </div>
            </div>
            <div style="margin-top:0.5rem; font-size:0.85rem;">
              ${
                h.rooms.length === 0
                  ? '<span class="muted">No rooms yet.</span>'
                  : h.rooms
                      .map(
                        (r) => `
                    <div style="display:flex; justify-content:space-between; align-items:center; padding:0.3rem 0; border-top:1px solid var(--border);">
                      <span>Rm ${escapeHtml(r.room_number)} (${escapeHtml(r.room_type)}) · ${formatPhp(r.monthly_rent)}/mo · ${r.occupied_beds}/${r.capacity} beds</span>
                      <span class="row-actions">
                        ${statusChip(r.status)}
                        <button type="button" class="btn btn-secondary btn-sm" data-delete-room="${r.id}">×</button>
                      </span>
                    </div>
                  `
                      )
                      .join('')
              }
            </div>
          </div>
        `
            )
            .join('');

    housesList.querySelectorAll('[data-add-room]').forEach((btn) => {
      btn.addEventListener('click', () => openAddRoomModal(Number(btn.dataset.addRoom)));
    });
    housesList.querySelectorAll('[data-edit-house]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const house = housesData.houses.find((x) => x.id === Number(btn.dataset.editHouse));
        if (house) openEditHouseModal(house);
      });
    });
    housesList.querySelectorAll('[data-delete-house]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this boarding house and its rooms?')) return;
        try {
          await apiFetch(`/api/houses/${btn.dataset.deleteHouse}`, { method: 'DELETE' });
          showGlobalAlert('Boarding house deleted.');
          loadLandlordPortal();
          loadHouses();
        } catch (err) {
          showGlobalAlert(err.message, 'error');
        }
      });
    });
    housesList.querySelectorAll('[data-delete-room]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remove this room?')) return;
        try {
          await apiFetch(`/api/rooms/${btn.dataset.deleteRoom}`, { method: 'DELETE' });
          showGlobalAlert('Room deleted.');
          loadLandlordPortal();
          loadHouses();
        } catch (err) {
          showGlobalAlert(err.message, 'error');
        }
      });
    });

    // Bookings table
    const bkBody = document.getElementById('landlord-bookings-body');
    bkBody.innerHTML =
      bookingsData.bookings.length === 0
        ? '<tr><td colspan="5" class="muted">No booking inquiries yet.</td></tr>'
        : bookingsData.bookings
            .map(
              (bk) => `
          <tr>
            <td><strong>${escapeHtml(bk.tenant_name)}</strong><br/><span class="muted" style="font-size:0.8rem;">${escapeHtml(bk.tenant_phone)}</span></td>
            <td>${escapeHtml(bk.house_name)} · Rm ${escapeHtml(bk.room_number)}</td>
            <td>${escapeHtml(bk.move_in_date)}</td>
            <td>${statusChip(bk.status)}</td>
            <td class="row-actions">
              ${
                bk.status === 'pending'
                  ? `<button type="button" class="btn btn-primary btn-sm" data-bk-status="${bk.id}:active">Approve &amp; Activate</button>
                     <button type="button" class="btn btn-danger btn-sm" data-bk-status="${bk.id}:rejected">Reject</button>`
                  : bk.status === 'active'
                  ? `<button type="button" class="btn btn-secondary btn-sm" data-bk-status="${bk.id}:ended">End Tenancy</button>`
                  : '<span class="muted">—</span>'
              }
            </td>
          </tr>
        `
            )
            .join('');

    bkBody.querySelectorAll('[data-bk-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const [id, status] = btn.dataset.bkStatus.split(':');
        try {
          const updated = await apiFetch(`/api/bookings/${id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
          });
          const emailNote = updated.emailNotification
            ? ` Email sent via ${updated.emailNotification.provider} (${updated.emailNotification.status}).`
            : '';
          showGlobalAlert(`Booking #${id} updated to ${status}.${emailNote}`);
          loadLandlordPortal();
          loadHouses();
        } catch (err) {
          showGlobalAlert(err.message, 'error');
        }
      });
    });

    // Bills table
    const billsBody = document.getElementById('landlord-bills-body');
    billsBody.innerHTML =
      billsData.bills.length === 0
        ? '<tr><td colspan="8" class="muted">No rent bills issued yet.</td></tr>'
        : billsData.bills
            .map(
              (b) => `
          <tr>
            <td>${escapeHtml(b.tenant_name)}</td>
            <td>${escapeHtml(b.house_name)} Rm ${escapeHtml(b.room_number)}</td>
            <td>${escapeHtml(b.billing_month)}</td>
            <td>${escapeHtml(b.due_date)}</td>
            <td>${formatPhp(b.total_due)}</td>
            <td>${formatPhp(b.amount_paid)}</td>
            <td>${statusChip(b.status)}</td>
            <td class="row-actions">
              ${
                b.balance_due > 0
                  ? `<button type="button" class="btn btn-primary btn-sm" data-cash-bill="${b.id}" data-balance="${b.balance_due}">Record Cash</button>`
                  : ''
              }
              ${
                Number(b.amount_paid) === 0
                  ? `<button type="button" class="btn btn-danger btn-sm" data-delete-bill="${b.id}">Delete</button>`
                  : ''
              }
            </td>
          </tr>
        `
            )
            .join('');

    billsBody.querySelectorAll('[data-cash-bill]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const billId = Number(btn.dataset.cashBill);
        const amount = Number(btn.dataset.balance);
        try {
          const data = await apiFetch('/api/payments/cash', {
            method: 'POST',
            body: JSON.stringify({ bill_id: billId, amount, method: 'cash' }),
          });
          showGlobalAlert(`Cash payment recorded! Official Receipt: ${data.payment.receipt_no}`);
          loadLandlordPortal();
        } catch (err) {
          showGlobalAlert(err.message, 'error');
        }
      });
    });

    billsBody.querySelectorAll('[data-delete-bill]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this unpaid bill?')) return;
        try {
          await apiFetch(`/api/bills/${btn.dataset.deleteBill}`, { method: 'DELETE' });
          showGlobalAlert('Rent bill deleted.');
          loadLandlordPortal();
        } catch (err) {
          showGlobalAlert(err.message, 'error');
        }
      });
    });

    // Wire Issue Bill button with active bookings
    document.getElementById('btn-open-issue-bill').onclick = () =>
      openIssueBillModal(bookingsData.bookings.filter((b) => b.status === 'active'));

    // Load Monthly Occupancy & Inquiries Report
    await loadLandlordReport(document.getElementById('report-month')?.value || 'ALL');
  } catch (err) {
    showGlobalAlert(err.message, 'error');
  }
}

document.getElementById('btn-export-csv-landlord').addEventListener('click', () => {
  if (state.token) {
    window.location.href = `/api/bills/export/csv?token=${encodeURIComponent(state.token)}`;
  }
});

// Landlord Interactive Address Map Picker (click or drag pin like online shop checkout)
function initLandlordPickerMap() {
  if (typeof window.L === 'undefined' || state.pickerMap) return;
  const container = document.getElementById('landlord-picker-map');
  if (!container) return;

  const initialLat = Number(document.getElementById('house-lat').value) || 16.0255;
  const initialLng = Number(document.getElementById('house-lng').value) || 120.2295;

  state.pickerMap = window.L.map('landlord-picker-map').setView([initialLat, initialLng], 15);
  const layers = createBaseTileLayers();
  layers.osm.addTo(state.pickerMap);
  window.L.control
    .layers({
      OpenStreetMap: layers.osm,
      'Esri Street': layers.esri,
    })
    .addTo(state.pickerMap);

  state.pickerMarker = window.L.marker([initialLat, initialLng], { draggable: true }).addTo(
    state.pickerMap
  );
  state.pickerMarker.bindPopup('Drag pin or click map to set boarding house address');

  state.pickerMap.on('click', (e) => {
    moveLandlordPin(e.latlng.lat, e.latlng.lng, true);
  });

  state.pickerMarker.on('dragend', () => {
    const pos = state.pickerMarker.getLatLng();
    moveLandlordPin(pos.lat, pos.lng, true);
  });
}

async function moveLandlordPin(lat, lng, shouldReverseGeocode = true) {
  const numLat = Number(lat);
  const numLng = Number(lng);
  document.getElementById('house-lat').value = numLat.toFixed(5);
  document.getElementById('house-lng').value = numLng.toFixed(5);

  if (state.pickerMarker) {
    state.pickerMarker.setLatLng([numLat, numLng]);
  }
  if (state.pickerMap) {
    state.pickerMap.panTo([numLat, numLng]);
  }

  if (!shouldReverseGeocode) return;

  const statusEl = document.getElementById('picker-geo-status');
  statusEl.textContent = `Pin set to ${numLat.toFixed(5)}, ${numLng.toFixed(5)} — looking up address...`;

  try {
    const data = await apiFetch(`/api/geo/reverse?lat=${numLat}&lng=${numLng}`);
    const loc = data.location;
    if (loc.street) document.getElementById('house-address').value = loc.street;
    if (loc.barangay) document.getElementById('house-barangay').value = loc.barangay;
    if (loc.city) document.getElementById('house-city').value = loc.city;
    statusEl.textContent = `Pinned: ${loc.displayName}`;
  } catch (err) {
    statusEl.textContent = `Pin moved (${numLat.toFixed(5)}, ${numLng.toFixed(5)}). ${err.message}`;
  }
}

document.getElementById('house-campus').addEventListener('change', (e) => {
  const campus = state.campuses[e.target.value];
  if (!campus) return;
  if (state.pickerMap) state.pickerMap.setView([campus.lat, campus.lng], 15);
  moveLandlordPin(campus.lat, campus.lng, false);
  document.getElementById('house-city').value = campus.city;
  document.getElementById('picker-geo-status').textContent = `Centered near ${e.target.value}. Click map to pin exact house.`;
});

document.getElementById('btn-gps-house').addEventListener('click', () => {
  const statusEl = document.getElementById('picker-geo-status');
  if (!navigator.geolocation) {
    statusEl.textContent = 'Browser GPS geolocation is not supported here.';
    return;
  }
  statusEl.textContent = 'Requesting current GPS location...';
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (state.pickerMap) state.pickerMap.setView([pos.coords.latitude, pos.coords.longitude], 16);
      moveLandlordPin(pos.coords.latitude, pos.coords.longitude, true);
    },
    (err) => {
      statusEl.textContent = `GPS unavailable (${err.message}). Click the map to pin manually.`;
    },
    { enableHighAccuracy: true, timeout: 6000 }
  );
});

// Geocode helper in Add House form
document.getElementById('btn-geocode-house').addEventListener('click', async () => {
  const q = `${document.getElementById('house-address').value} ${
    document.getElementById('house-city').value
  }`.trim();
  const errBox = document.getElementById('create-house-err');
  errBox.classList.add('hidden');
  try {
    const data = await apiFetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
    if (!data.results || data.results.length === 0) {
      throw new Error('Address not found on OpenStreetMap. Click the map to pin manually.');
    }
    const top = data.results[0];
    if (state.pickerMap) state.pickerMap.setView([top.lat, top.lng], 16);
    moveLandlordPin(top.lat, top.lng, false);
    document.getElementById('picker-geo-status').textContent = `Located: ${top.displayName}`;
    showGlobalAlert(`Coordinates filled from Nominatim: ${top.displayName}`);
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
});

document.getElementById('create-house-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errBox = document.getElementById('create-house-err');
  errBox.classList.add('hidden');
  try {
    await apiFetch('/api/houses', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('house-name').value,
        nearest_campus: document.getElementById('house-campus').value,
        address: document.getElementById('house-address').value,
        barangay: document.getElementById('house-barangay').value,
        city: document.getElementById('house-city').value,
        gender_policy: document.getElementById('house-policy').value,
        lat: Number(document.getElementById('house-lat').value),
        lng: Number(document.getElementById('house-lng').value),
        curfew: document.getElementById('house-curfew').value,
        amenities: document.getElementById('house-amenities').value,
        image_url: document.getElementById('house-image-url').value,
      }),
    });
    e.target.reset();
    showGlobalAlert('New boarding house listed!');
    loadLandlordPortal();
    loadHouses();
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
});

function openAddRoomModal(houseId) {
  document.getElementById('landlord-modal-title').textContent = 'Add Room to Boarding House';
  const body = document.getElementById('landlord-modal-body');
  body.innerHTML = `
    <form id="add-room-form" class="stack">
      <div id="modal-err" class="alert alert-error hidden"></div>
      <div class="grid-2">
        <div class="field"><label>Room Number</label><input id="rm-num" required placeholder="105" /></div>
        <div class="field">
          <label>Room Type</label>
          <select id="rm-type">
            <option value="Bedspace">Bedspace</option>
            <option value="Solo">Solo</option>
            <option value="Twin">Twin</option>
            <option value="Quad">Quad</option>
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div class="field"><label>Monthly Rent (₱)</label><input id="rm-rent" type="number" min="500" required value="2500" /></div>
        <div class="field"><label>Utilities Fee (₱)</label><input id="rm-utils" type="number" min="0" required value="350" /></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>Capacity (beds)</label><input id="rm-cap" type="number" min="1" required value="4" /></div>
        <div class="field"><label>Description</label><input id="rm-desc" value="Study desk, Wi-Fi, electric fan" /></div>
      </div>
      <button type="submit" class="btn btn-primary">Save Room</button>
    </form>
  `;
  openModal('landlord-modal');

  document.getElementById('add-room-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/houses/${houseId}/rooms`, {
        method: 'POST',
        body: JSON.stringify({
          room_number: document.getElementById('rm-num').value,
          room_type: document.getElementById('rm-type').value,
          monthly_rent: Number(document.getElementById('rm-rent').value),
          utilities_fee: Number(document.getElementById('rm-utils').value),
          capacity: Number(document.getElementById('rm-cap').value),
          description: document.getElementById('rm-desc').value,
        }),
      });
      closeModal('landlord-modal');
      showGlobalAlert('Room added!');
      loadLandlordPortal();
      loadHouses();
    } catch (err) {
      const box = document.getElementById('modal-err');
      box.textContent = err.message;
      box.classList.remove('hidden');
    }
  });
}

function openEditHouseModal(house) {
  document.getElementById('landlord-modal-title').textContent = `Edit ${house.name}`;
  const body = document.getElementById('landlord-modal-body');
  body.innerHTML = `
    <form id="edit-house-form" class="stack">
      <div id="modal-err" class="alert alert-error hidden"></div>
      <div class="field"><label>Boarding House Name</label><input id="eh-name" required value="${escapeHtml(house.name)}" /></div>
      <div class="grid-2">
        <div class="field"><label>Street Address</label><input id="eh-addr" required value="${escapeHtml(house.address)}" /></div>
        <div class="field"><label>Curfew</label><input id="eh-curfew" required value="${escapeHtml(house.curfew)}" /></div>
      </div>
      <button type="submit" class="btn btn-primary">Update House</button>
    </form>
  `;
  openModal('landlord-modal');

  document.getElementById('edit-house-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/houses/${house.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: document.getElementById('eh-name').value,
          address: document.getElementById('eh-addr').value,
          curfew: document.getElementById('eh-curfew').value,
        }),
      });
      closeModal('landlord-modal');
      showGlobalAlert('Boarding house updated!');
      loadLandlordPortal();
      loadHouses();
    } catch (err) {
      const box = document.getElementById('modal-err');
      box.textContent = err.message;
      box.classList.remove('hidden');
    }
  });
}

function openIssueBillModal(activeBookings) {
  document.getElementById('landlord-modal-title').textContent = 'Issue Monthly Rent Bill';
  const body = document.getElementById('landlord-modal-body');
  if (activeBookings.length === 0) {
    body.innerHTML = '<div class="empty-state">No active tenant bookings found to bill.</div>';
    openModal('landlord-modal');
    return;
  }

  body.innerHTML = `
    <form id="issue-bill-form" class="stack">
      <div id="modal-err" class="alert alert-error hidden"></div>
      <div class="field">
        <label>Active Tenant &amp; Room</label>
        <select id="ib-booking">
          ${activeBookings
            .map(
              (b) =>
                `<option value="${b.id}">${escapeHtml(b.tenant_name)} — ${escapeHtml(
                  b.house_name
                )} Rm ${escapeHtml(b.room_number)}</option>`
            )
            .join('')}
        </select>
      </div>
      <div class="grid-2">
        <div class="field"><label>Billing Month (YYYY-MM)</label><input id="ib-month" required value="2027-01" /></div>
        <div class="field"><label>Due Date (YYYY-MM-DD)</label><input id="ib-due" type="date" required value="2027-01-05" /></div>
      </div>
      <button type="submit" class="btn btn-primary">Issue Bill</button>
    </form>
  `;
  openModal('landlord-modal');

  document.getElementById('issue-bill-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/bills', {
        method: 'POST',
        body: JSON.stringify({
          booking_id: Number(document.getElementById('ib-booking').value),
          billing_month: document.getElementById('ib-month').value,
          due_date: document.getElementById('ib-due').value,
        }),
      });
      closeModal('landlord-modal');
      showGlobalAlert('Monthly rent bill issued!');
      loadLandlordPortal();
    } catch (err) {
      const box = document.getElementById('modal-err');
      box.textContent = err.message;
      box.classList.remove('hidden');
    }
  });
}

// Check payment redirect status on page load
function handlePaymentRedirectBanner() {
  const params = new URLSearchParams(window.location.search);
  const paymentStatus = params.get('payment');
  if (!paymentStatus) return;

  const receipt = params.get('receipt');
  if (paymentStatus === 'success') {
    showGlobalAlert(
      `Payment confirmed via verified webhook! Official receipt ${receipt || ''} is listed in your ledger.`
    );
    switchTab('rent');
  } else if (paymentStatus === 'failed' || paymentStatus === 'cancelled') {
    showGlobalAlert(`Test payment was ${paymentStatus}. Your bill remains unpaid.`, 'error');
    switchTab('rent');
  }
  window.history.replaceState({}, document.title, '/');
}

// Tenant <-> Landlord Chat
async function openChatWith(houseId, partnerId, houseName, partnerName) {
  if (!state.user) {
    window.openAuthModal();
    showGlobalAlert('Please sign in to chat with the landlord or tenant.', 'error');
    return;
  }
  state.activeChat = {
    houseId: Number(houseId),
    partnerId: Number(partnerId),
    houseName: houseName || `House #${houseId}`,
    partnerName: partnerName || `User #${partnerId}`,
  };
  switchTab('chat');
}

async function loadChatTab() {
  const guestEl = document.getElementById('chat-guest-prompt');
  const contentEl = document.getElementById('chat-content');
  if (!state.user) {
    guestEl.classList.remove('hidden');
    contentEl.classList.add('hidden');
    return;
  }
  guestEl.classList.add('hidden');
  contentEl.classList.remove('hidden');

  try {
    const data = await apiFetch('/api/chat/threads');
    const threadsEl = document.getElementById('chat-threads-list');
    if (data.threads.length === 0 && !state.activeChat) {
      threadsEl.innerHTML = '<div class="muted" style="font-size:0.85rem;">No conversations yet. Click "Chat Landlord" on any boarding house!</div>';
    } else {
      threadsEl.innerHTML = data.threads
        .map((t) => {
          const isActive =
            state.activeChat &&
            state.activeChat.houseId === t.boarding_house_id &&
            state.activeChat.partnerId === t.partner_id;
          return `
            <button type="button" class="chat-thread-btn ${isActive ? 'active' : ''}"
              data-thread-house="${t.boarding_house_id}"
              data-thread-partner="${t.partner_id}"
              data-thread-hname="${escapeHtml(t.house_name)}"
              data-thread-pname="${escapeHtml(t.partner_name)}">
              <div style="display:flex; justify-content:space-between; gap:0.4rem;">
                <strong style="font-size:0.88rem;">${escapeHtml(t.partner_name)}</strong>
                ${t.unread_count > 0 ? `<span class="chip chip-danger">${t.unread_count}</span>` : ''}
              </div>
              <div class="muted" style="font-size:0.78rem;">${escapeHtml(t.house_name)}</div>
              <div class="muted" style="font-size:0.78rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(t.last_message)}</div>
            </button>
          `;
        })
        .join('');

      threadsEl.querySelectorAll('[data-thread-house]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.activeChat = {
            houseId: Number(btn.dataset.threadHouse),
            partnerId: Number(btn.dataset.threadPartner),
            houseName: btn.dataset.threadHname,
            partnerName: btn.dataset.threadPname,
          };
          loadChatTab();
        });
      });
    }

    if (!state.activeChat && data.threads.length > 0) {
      const first = data.threads[0];
      state.activeChat = {
        houseId: first.boarding_house_id,
        partnerId: first.partner_id,
        houseName: first.house_name,
        partnerName: first.partner_name,
      };
    }

    if (state.activeChat) {
      await loadChatMessages(state.activeChat);
    }
  } catch (err) {
    showGlobalAlert(err.message, 'error');
  }
}

async function loadChatMessages(chat) {
  const headerEl = document.getElementById('chat-active-header');
  const boxEl = document.getElementById('chat-messages-box');
  const formEl = document.getElementById('chat-send-form');

  headerEl.textContent = `${chat.houseName} — Chat with ${chat.partnerName}`;
  formEl.classList.remove('hidden');

  const data = await apiFetch(
    `/api/chat/messages?houseId=${chat.houseId}&partnerId=${chat.partnerId}`
  );
  if (data.messages.length === 0) {
    boxEl.innerHTML = '<div class="muted">No messages yet. Say hello and ask about amenities or room availability!</div>';
  } else {
    boxEl.innerHTML = data.messages
      .map((m) => {
        const mine = Number(m.sender_id) === Number(state.user.id);
        return `
          <div class="chat-bubble ${mine ? 'mine' : 'theirs'}">
            <div style="font-size:0.75rem; opacity:0.8; margin-bottom:0.15rem;">${escapeHtml(m.sender_name)} · ${escapeHtml(m.created_at)}</div>
            <div>${escapeHtml(m.message)}</div>
          </div>
        `;
      })
      .join('');
    boxEl.scrollTop = boxEl.scrollHeight;
  }
}

document.getElementById('chat-send-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.activeChat) return;
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text) return;

  try {
    await apiFetch('/api/chat/messages', {
      method: 'POST',
      body: JSON.stringify({
        boarding_house_id: state.activeChat.houseId,
        receiver_id: state.activeChat.partnerId,
        message: text,
      }),
    });
    input.value = '';
    await loadChatTab();
  } catch (err) {
    showGlobalAlert(err.message, 'error');
  }
});

// Landlord Monthly Occupancy & Inquiries Report
async function loadLandlordReport(month = 'ALL') {
  const highlightsEl = document.getElementById('landlord-report-highlights');
  const bodyEl = document.getElementById('landlord-report-body');
  if (!highlightsEl || !bodyEl) return;

  try {
    const data = await apiFetch(`/api/reports/landlord?month=${encodeURIComponent(month)}`);
    const r = data.report;
    const occ = r.highlights.mostOccupied;
    const inq = r.highlights.mostInquired;

    highlightsEl.innerHTML = `
      <div class="stat-card">
        <div class="stat-label">Most Occupied House</div>
        <div class="stat-value" style="font-size:1.1rem;">${occ ? escapeHtml(occ.house_name) : '—'}</div>
        <div class="muted">${occ ? `${occ.occupancy_rate}% occupied (${occ.occupied_beds}/${occ.total_capacity} beds)` : ''}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Most Inquired (${escapeHtml(r.month)})</div>
        <div class="stat-value" style="font-size:1.1rem;">${inq ? escapeHtml(inq.house_name) : '—'}</div>
        <div class="muted">${inq ? `${inq.inquiries_count} inquiries (${inq.pending_inquiries} pending)` : ''}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Inquiries (${escapeHtml(r.month)})</div>
        <div class="stat-value">${r.totals.totalInquiries}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Report Collected (${escapeHtml(r.month)})</div>
        <div class="stat-value" style="color:var(--primary);">${formatPhp(r.totals.totalCollected)}</div>
      </div>
    `;

    bodyEl.innerHTML =
      r.properties.length === 0
        ? '<tr><td colspan="6" class="muted">No properties to report.</td></tr>'
        : r.properties
            .map(
              (p) => `
          <tr>
            <td><strong>${escapeHtml(p.house_name)}</strong></td>
            <td>${escapeHtml(p.nearest_campus)}</td>
            <td style="min-width:140px;">
              <div>${p.occupied_beds}/${p.total_capacity} beds (${p.occupancy_rate}%)</div>
              <div class="progress-track"><div class="progress-fill" style="width:${p.occupancy_rate}%;"></div></div>
            </td>
            <td><strong>${p.inquiries_count}</strong> <span class="muted">(${p.pending_inquiries} pending)</span></td>
            <td>${p.active_bookings}</td>
            <td>${formatPhp(p.total_collected)}</td>
          </tr>
        `
            )
            .join('');
  } catch (err) {
    showGlobalAlert(err.message, 'error');
  }
}

document.getElementById('btn-generate-report')?.addEventListener('click', () => {
  const month = document.getElementById('report-month').value || 'ALL';
  loadLandlordReport(month);
});

document.getElementById('btn-report-all')?.addEventListener('click', () => {
  loadLandlordReport('ALL');
});

document.getElementById('btn-download-report-csv')?.addEventListener('click', () => {
  if (!state.token) return;
  const month = document.getElementById('report-month').value || 'ALL';
  window.location.href = `/api/reports/landlord/csv?month=${encodeURIComponent(
    month
  )}&token=${encodeURIComponent(state.token)}`;
});

// Bootstrap App
async function boot() {
  initMap();
  await restoreSession();
  await loadHouses();
  handlePaymentRedirectBanner();
}

boot();
// JayrCadorna