import { Router } from 'express';
import {
  createHouse,
  createRoom,
  deleteHouse,
  deleteRoom,
  getHouseById,
  listHouses,
  updateHouse,
  updateRoom,
} from '../controllers/houseController.js';
import { authenticate, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.get(
  '/houses/mine',
  authenticate,
  requireRole('landlord'),
  (req, res, next) => {
    req.query.mine = 'true';
    next();
  },
  listHouses
);

router.get('/houses', listHouses);
router.get('/houses/:id', getHouseById);
router.post('/houses', authenticate, requireRole('landlord'), createHouse);
router.put('/houses/:id', authenticate, requireRole('landlord'), updateHouse);
router.delete('/houses/:id', authenticate, requireRole('landlord'), deleteHouse);

router.post('/houses/:houseId/rooms', authenticate, requireRole('landlord'), createRoom);
router.put('/rooms/:id', authenticate, requireRole('landlord'), updateRoom);
router.delete('/rooms/:id', authenticate, requireRole('landlord'), deleteRoom);

export default router;
