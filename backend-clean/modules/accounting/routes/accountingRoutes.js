import express from 'express';
import asyncHandler from 'express-async-handler';
import { accountingAccess } from '../middleware/accountingAccessMiddleware.js';
import {
  capital,
  operations,
  overview,
  parties,
  reports,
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

export default router;
