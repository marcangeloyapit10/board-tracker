import { Router } from 'express';
import {
  getOnlineStatus,
  handleWebhook,
  listPayments,
  recordCashPayment,
  startOnlineCheckout,
} from '../controllers/paymentController.js';
import { authenticate, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/online/status', getOnlineStatus);
router.get('/', authenticate, listPayments);
router.post('/checkout', authenticate, requireRole('tenant'), startOnlineCheckout);
router.post('/cash', authenticate, requireRole('landlord'), recordCashPayment);
router.post('/webhook', handleWebhook);

export default router;
