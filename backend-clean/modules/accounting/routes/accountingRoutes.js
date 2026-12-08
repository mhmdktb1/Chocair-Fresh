import express from 'express';
import { accountingAuth } from '../middleware/accountingAuthMiddleware.js';
import { protect, admin } from '../../../middleware/authMiddleware.js';
import {
  adminSession, me, dashboard, transactions, purchases, suppliers, customers, employees, debts,
  cashSafe, reports, dailyClosing, withdrawals, auditLogs,
} from '../controllers/accountingController.js';

const router = express.Router();

router.post('/auth/admin-session', protect, admin, adminSession);
router.use(accountingAuth);
router.get('/me', me);
router.get('/dashboard', dashboard);

const crud = (path, handlers) => {
  router.get(path, handlers.list);
  router.post(path, handlers.create);
  if (handlers.update) router.put(`${path}/:id`, handlers.update);
  if (handlers.remove) router.delete(`${path}/:id`, handlers.remove);
};

crud('/transactions', transactions);
router.get('/purchases', purchases.list);
router.post('/purchases', purchases.create);
crud('/suppliers', suppliers);
crud('/customers', customers);
crud('/employees', employees);
crud('/debts', debts);
router.get('/cash', cashSafe.accounts);
router.post('/cash', cashSafe.record);
router.get('/safe', cashSafe.accounts);
router.post('/safe', cashSafe.record);
router.get('/reports', reports);
crud('/daily-closing', dailyClosing);
crud('/owner-withdrawals', withdrawals);
router.get('/audit-logs', auditLogs);

export default router;
