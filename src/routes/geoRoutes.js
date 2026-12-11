import { Router } from 'express';
import {
  computeCampusRoute,
  getSystemAudit,
  searchLocation,
} from '../controllers/geoController.js';

const router = Router();

router.get('/geo/search', searchLocation);
router.get('/geo/distance', computeCampusRoute);
router.get('/system/audit', getSystemAudit);

export default router;
