import { Router } from 'express';
import {
  exportLandlordReportCsv,
  getLandlordReport,
} from '../controllers/reportController.js';
import { authenticate, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/landlord', authenticate, requireRole('landlord'), getLandlordReport);
router.get('/landlord/csv', authenticate, requireRole('landlord'), exportLandlordReportCsv);

export default router;
