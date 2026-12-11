import { Router } from 'express';
import {
  createBill,
  deleteBill,
  exportCsv,
  listBills,
  updateBill,
} from '../controllers/billController.js';
import { authenticate, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/', authenticate, listBills);
router.get('/export/csv', authenticate, exportCsv);
router.post('/', authenticate, requireRole('landlord'), createBill);
router.put('/:id', authenticate, requireRole('landlord'), updateBill);
router.delete('/:id', authenticate, requireRole('landlord'), deleteBill);

export default router;
