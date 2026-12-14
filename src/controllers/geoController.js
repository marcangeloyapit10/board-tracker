import { getTableCounts } from '../db/seed.js';
import { geocodeAddress, getRouteToCampus, reverseGeocode } from '../services/geoService.js';
import { readRecentAuditLogs } from '../utils/auditLogger.js';
import { asyncHandler } from '../utils/errors.js';

export const searchLocation = asyncHandler(async (req, res) => {
  const results = await geocodeAddress(req.query.q);
  res.json({ results });
});

export const reverseLocation = asyncHandler(async (req, res) => {
  const location = await reverseGeocode(req.query.lat, req.query.lng);
  res.json({ location });
});

export const computeCampusRoute = asyncHandler(async (req, res) => {
  const route = await getRouteToCampus({
    lat: req.query.lat,
    lng: req.query.lng,
    campus: req.query.campus,
  });
  res.json({ route });
});

export const getSystemAudit = asyncHandler(async (_req, res) => {
  const logs = await readRecentAuditLogs(25);
  const counts = getTableCounts();
  res.json({ counts, recentAuditLogs: logs });
});
