import express from 'express';
import {
  createShareController,
  retrieveShareController,
  deleteShareController,
} from '../controllers/textShare.controller.js';
import {
  shareCreateLimiter,
  shareRetrieveLimiter,
  shareDeleteLimiter,
} from '../middleware/rateLimit.middleware.js';

const router = express.Router();

// Public, account-free endpoints — work identically for guests and logged-in users.
// Content is stored exclusively in server RAM with automatic TTL expiration.
router.post('/create', shareCreateLimiter, createShareController);
router.post('/retrieve', shareRetrieveLimiter, retrieveShareController);
router.delete('/delete', shareDeleteLimiter, deleteShareController);

export default router;
