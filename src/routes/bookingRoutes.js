import { Router } from 'express';
import {
  createBooking,
  getMyEmailLogs,
  listBookings,
  updateBookingStatus,
} from '../controllers/bookingController.js';
import { authenticate, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/', authenticate, listBookings);
router.get('/emails', authenticate, getMyEmailLogs);
router.post('/', authenticate, requireRole('tenant'), createBooking);
router.patch('/:id/status', authenticate, requireRole('landlord'), updateBookingStatus);

export default router;
