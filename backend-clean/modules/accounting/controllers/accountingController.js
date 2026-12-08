import {
  AccountingTransaction, AccountingAccount, AccountingSupplier, AccountingCustomer,
  AccountingEmployee, AccountingDebt, AccountingDailyClosing, AccountingOwnerWithdrawal,
  AccountingAuditLog,
} from '../models/accountingModels.js';
import { audit, loginAccountingUser, issueAdminAccountingSession, AccountingModels } from '../services/accountingService.js';
import { validateLogin, validateMoneyRecord, validateParty } from '../validators/accountingValidators.js';
import { connectAccountingDB } from '../config/accountingDb.js';

export const login = async (req, res) => {
  const error = validateLogin(req.body);
  if (error) return res.status(400).json({ message: error });
  try {
    await connectAccountingDB();
    res.json(await loginAccountingUser(req.body.username, req.body.password));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

export const adminSession = async (req, res) => {
  try {
    await connectAccountingDB();
    res.json(await issueAdminAccountingSession(req.user));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
};

export const me = (req, res) => res.json({ user: req.accountingUser });

const listAndCreate = (Model, entity) => ({
  list: async (req, res) => res.json(await Model.find().sort({ createdAt: -1 }).limit(500)),
  create: async (req, res) => {
    const error = entity === 'party' ? validateParty(req.body) : validateMoneyRecord(req.body);
    if (error) return res.status(400).json({ message: error });
    const record = await Model.create(req.body);
    await audit(req, 'create', entity, record._id, req.body);
    res.status(201).json(record);
  },
  update: async (req, res) => {
    const record = await Model.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!record) return res.status(404).json({ message: 'Accounting record not found' });
    await audit(req, 'update', entity, record._id, req.body);
    res.json(record);
  },
  remove: async (req, res) => {
    const record = await Model.findByIdAndDelete(req.params.id);
    if (!record) return res.status(404).json({ message: 'Accounting record not found' });
    await audit(req, 'delete', entity, record._id, { deletedRecord: record });
    res.status(204).end();
  },
});

export const transactions = listAndCreate(AccountingTransaction, 'transaction');
export const suppliers = listAndCreate(AccountingSupplier, 'party');
export const customers = listAndCreate(AccountingCustomer, 'party');
export const employees = listAndCreate(AccountingEmployee, 'employee');
export const debts = listAndCreate(AccountingDebt, 'debt');

export const purchases = {
  list: async (req, res) => res.json(await AccountingTransaction.find({ type: 'expense', category: 'purchase' }).sort({ createdAt: -1 })),
  create: async (req, res) => {
    const error = validateMoneyRecord(req.body);
    if (error) return res.status(400).json({ message: error });
    const record = await AccountingTransaction.create({ ...req.body, type: 'expense', category: 'purchase', direction: 'out', account: req.body.account || 'cash' });
    await audit(req, 'create', 'purchase', record._id, req.body);
    res.status(201).json(record);
  },
};

export const cashSafe = {
  accounts: async (req, res) => {
    const [cash, safe] = await Promise.all([
      AccountingAccount.find({ type: 'cash' }),
      AccountingAccount.find({ type: 'safe' }),
    ]);
    res.json({ cash, safe });
  },
  record: async (req, res) => {
    const error = validateMoneyRecord(req.body);
    if (error) return res.status(400).json({ message: error });
    if (!['cash', 'safe'].includes(req.body.account)) return res.status(400).json({ message: 'Account must be cash or safe' });
    const record = await AccountingTransaction.create({
      type: req.body.type || 'adjustment', category: req.body.category || 'cash_management',
      description: req.body.description || '', amount: req.body.amount, account: req.body.account,
      direction: req.body.direction || 'in', createdBy: req.accountingUser._id,
    });
    await audit(req, 'create', `${req.body.account}_movement`, record._id, req.body);
    res.status(201).json(record);
  },
};

export const dashboard = async (req, res) => {
  const [income, expense, transactions, debts, suppliers, customers, employees] = await Promise.all([
    AccountingTransaction.aggregate([{ $match: { type: 'income' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
    AccountingTransaction.aggregate([{ $match: { type: 'expense' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
    AccountingTransaction.countDocuments(), AccountingDebt.countDocuments({ status: { $ne: 'paid' } }),
    AccountingSupplier.countDocuments(), AccountingCustomer.countDocuments(), AccountingEmployee.countDocuments({ active: true }),
  ]);
  res.json({
    totals: { income: income[0]?.total || 0, expense: expense[0]?.total || 0, profit: (income[0]?.total || 0) - (expense[0]?.total || 0) },
    counts: { transactions, openDebts: debts, suppliers, customers, employees },
  });
};

export const reports = async (req, res) => {
  const byType = await AccountingTransaction.aggregate([{ $group: { _id: { type: '$type', account: '$account' }, total: { $sum: '$amount' }, count: { $sum: 1 } } }, { $sort: { '_id.type': 1 } }]);
  res.json({ generatedAt: new Date().toISOString(), byType });
};

export const dailyClosing = {
  list: async (req, res) => res.json(await AccountingDailyClosing.find().sort({ date: -1 }).limit(100)),
  create: async (req, res) => {
    const record = await AccountingDailyClosing.create({ ...req.body, createdBy: req.accountingUser._id });
    await audit(req, 'create', 'daily_closing', record._id, req.body);
    res.status(201).json(record);
  },
};

export const withdrawals = {
  list: async (req, res) => res.json(await AccountingOwnerWithdrawal.find().sort({ createdAt: -1 })),
  create: async (req, res) => {
    const error = validateMoneyRecord(req.body); if (error) return res.status(400).json({ message: error });
    const record = await AccountingOwnerWithdrawal.create({ ...req.body, createdBy: req.accountingUser._id });
    await audit(req, 'create', 'owner_withdrawal', record._id, req.body);
    res.status(201).json(record);
  },
};

export const auditLogs = async (req, res) => res.json(await AccountingAuditLog.find().sort({ createdAt: -1 }).limit(200));
