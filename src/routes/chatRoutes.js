import { Router } from 'express';
import {
  listChatThreads,
  listMessages,
  sendMessage,
} from '../controllers/chatController.js';
import { authenticate } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/threads', authenticate, listChatThreads);
router.get('/messages', authenticate, listMessages);
router.post('/messages', authenticate, sendMessage);

export default router;
