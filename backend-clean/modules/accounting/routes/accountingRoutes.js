import express from 'express';
import asyncHandler from 'express-async-handler';
import { accountingAccess } from '../middleware/accountingAccessMiddleware.js';
import {
  analytics,
  capital,
  landlord,
  operations,
  overview,
  parties,
  reports,
  reset,
  summary,
  treasury,
} from '../controllers/accountingController.js';

const router = express.Router();

router.use(accountingAccess);

router.get('/overview', asyncHandler(overview));

router.get('/parties', asyncHandler(parties.list));
router.post('/parties', asyncHandler(parties.create));
router.patch('/parties/:id', asyncHandler(parties.update));
router.get('/parties/:id/statement', asyncHandler(parties.statement));

router.get('/operations', asyncHandler(operations.list));
router.post('/operations', asyncHandler(operations.create));
router.post('/operations/preview', asyncHandler(operations.preview));
router.get('/operations/:id', asyncHandler(operations.get));
router.put('/operations/:id', asyncHandler(operations.correct));
router.post('/operations/:id/void', asyncHandler(operations.void));

router.get('/treasury', asyncHandler(treasury));
router.get('/capital', asyncHandler(capital));
router.get('/reports', asyncHandler(reports));
router.get('/analytics', asyncHandler(analytics));
router.get('/summaries/:section', asyncHandler(summary));
router.post('/reset', asyncHandler(reset));
router.get('/landlord', asyncHandler(landlord.account));
router.put('/landlord/settings', asyncHandler(landlord.settings));

export default router;
