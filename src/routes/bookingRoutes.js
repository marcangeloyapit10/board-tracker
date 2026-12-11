import { Router } from 'express';
import {
  createBooking,
  listBookings,
  updateBookingStatus,
} from '../controllers/bookingController.js';
import { authenticate, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/', authenticate, listBookings);
router.post('/', authenticate, requireRole('tenant'), createBooking);
router.patch('/:id/status', authenticate, requireRole('landlord'), updateBookingStatus);

export default router;
