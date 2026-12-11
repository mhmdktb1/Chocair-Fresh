import asyncHandler from 'express-async-handler';
import { protect, admin } from '../../../middleware/authMiddleware.js';
import { ensureRentAccruals } from '../services/landlordService.js';
import { ensureSeedData } from '../services/partyService.js';

// Reuses the store's admin session; any existing admin may use accounting.
export const accountingAccess = [
  protect,
  admin,
  asyncHandler(async (req, res, next) => {
    await ensureSeedData();
    await ensureRentAccruals();
    next();
  }),
];
