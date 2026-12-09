import express from 'express';
import asyncHandler from 'express-async-handler';
import { protect, admin } from '../../../middleware/authMiddleware.js';
import { accountingAuth } from '../middleware/accountingAuthMiddleware.js';
import {
  adminSession,
  auditLogs,
  accounts,
  cashSafe,
  customers,
  dashboard,
  dailyClosings,
  debts,
  employees,
  inventoryValuations,
  landlordTransactions,
  me,
  purchases,
  reports,
  suppliers,
  transactions,
  withdrawals,
} from '../controllers/accountingController.js';

const router = express.Router();

router.post('/auth/admin-session', protect, admin, asyncHandler(adminSession));
router.use(accountingAuth);
router.get('/auth/me', me);
router.get('/dashboard', asyncHandler(dashboard));
router.get('/accounts', asyncHandler(accounts));

const registerCollection = (path, handlers) => {
  router.get(path, asyncHandler(handlers.list));
  router.post(path, asyncHandler(handlers.create));
};

registerCollection('/transactions', transactions);
registerCollection('/purchases', purchases);
registerCollection('/suppliers', suppliers);
registerCollection('/customers', customers);
registerCollection('/employees', employees);
registerCollection('/debts', debts);
registerCollection('/daily-closings', dailyClosings);
registerCollection('/owner-withdrawals', withdrawals);
registerCollection('/landlord-transactions', landlordTransactions);
registerCollection('/inventory-valuations', inventoryValuations);
router.get('/cash', asyncHandler(cashSafe.accounts));
router.post('/cash', asyncHandler(cashSafe.record));
router.get('/safe', asyncHandler(cashSafe.accounts));
router.post('/safe', asyncHandler(cashSafe.record));
router.get('/reports', asyncHandler(reports));
router.get('/audit-logs', asyncHandler(auditLogs));

export default router;
