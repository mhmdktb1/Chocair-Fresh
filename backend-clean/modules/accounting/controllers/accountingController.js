import { connectAccountingDB } from '../config/accountingDb.js';
import {
  AccountingTransaction,
  AccountingAccount,
  AccountingSupplier,
  AccountingCustomer,
  AccountingEmployee,
  AccountingDebt,
  AccountingDailyClosing,
  AccountingOwnerWithdrawal,
  AccountingLandlordTransaction,
  AccountingInventoryValuation,
  AccountingAuditLog,
} from '../models/accountingModels.js';
import { audit, loginAccountingUser } from '../services/accountingService.js';
import { validateDebt, validateLogin, validateParty, validateTransaction } from '../validators/accountingValidators.js';

const requestBody = (body) => (
  body && typeof body === 'object' && !Array.isArray(body) ? body : {}
);

export const login = async (req, res) => {
  const body = requestBody(req.body);
  const error = validateLogin(body);
  if (error) return res.status(400).json({ message: error });
  await connectAccountingDB();
  res.json(await loginAccountingUser(body.username, body.password));
};

export const me = (req, res) => res.json({
  user: {
    id: req.accountingUser._id,
    username: req.accountingUser.username,
    displayName: req.accountingUser.displayName,
    role: req.accountingUser.role,
  },
});

export const dashboard = async (req, res) => {
  const [totals, transactionCount, openDebts, suppliers, customers, employees] = await Promise.all([
    AccountingTransaction.aggregate([
      { $group: { _id: '$type', total: { $sum: '$amount' } } },
    ]),
    AccountingTransaction.countDocuments(),
    AccountingDebt.countDocuments({ status: 'open' }),
    AccountingSupplier.countDocuments({ active: true }),
    AccountingCustomer.countDocuments({ active: true }),
    AccountingEmployee.countDocuments({ active: true }),
  ]);
  const income = totals.find((item) => item._id === 'income')?.total || 0;
  const expense = totals.find((item) => item._id === 'expense')?.total || 0;
  res.json({
    totals: { income, expense, profit: income - expense },
    counts: { transactions: transactionCount, openDebts, suppliers, customers, employees },
  });
};

const listRecords = (Model) => async (req, res) => {
  const records = await Model.find().sort({ createdAt: -1 }).limit(500).lean();
  res.json(records);
};

const createRecord = (Model, entity, validate, shape) => async (req, res) => {
  const body = requestBody(req.body);
  const error = validate(body);
  if (error) return res.status(400).json({ message: error });
  const record = await Model.create(shape(body, req.accountingUser));
  await audit(req.accountingUser, 'create', entity, record._id, record.toObject());
  res.status(201).json(record);
};

const transactionFields = (body, user, typeOverride) => ({
  type: typeOverride || body.type,
  category: body.category.trim(),
  description: body.description.trim(),
  amount: Number(body.amount),
  account: body.account,
  direction: typeOverride === 'expense' || body.type === 'expense' ? 'out' : 'in',
  transactionDate: body.transactionDate || new Date(),
  counterparty: typeof body.counterparty === 'string' ? body.counterparty.trim() : '',
  createdBy: user._id,
});

export const transactions = {
  list: listRecords(AccountingTransaction),
  create: createRecord(AccountingTransaction, 'transaction', validateTransaction, transactionFields),
};

export const purchases = {
  list: async (req, res) => {
    res.json(await AccountingTransaction.find({ type: 'expense', category: 'purchase' }).sort({ createdAt: -1 }).limit(500).lean());
  },
  create: createRecord(
    AccountingTransaction,
    'purchase',
    (body) => validateTransaction({ ...body, type: 'expense', category: 'purchase' }),
    (body, user) => transactionFields({ ...body, type: 'expense', category: 'purchase' }, user, 'expense'),
  ),
};

const partyRecord = (body) => ({
  name: body.name.trim(),
  phone: typeof body.phone === 'string' ? body.phone.trim() : '',
  email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : '',
  notes: typeof body.notes === 'string' ? body.notes.trim() : '',
});
const simpleRecord = (Model, entity) => ({
  list: listRecords(Model),
  create: createRecord(Model, entity, validateParty, partyRecord),
});

export const suppliers = simpleRecord(AccountingSupplier, 'supplier');
export const customers = simpleRecord(AccountingCustomer, 'customer');
export const employees = {
  list: listRecords(AccountingEmployee),
  create: createRecord(AccountingEmployee, 'employee', (body) => {
    const partyError = validateParty(body);
    if (partyError) return partyError;
    if (body.salary != null && (!Number.isFinite(Number(body.salary)) || Number(body.salary) < 0)) {
      return 'Salary must be a non-negative amount';
    }
    return null;
  }, (body) => ({
    ...partyRecord(body),
    position: typeof body.position === 'string' ? body.position.trim() : '',
    salary: Number(body.salary) || 0,
  })),
};
export const debts = {
  list: listRecords(AccountingDebt),
  create: createRecord(AccountingDebt, 'debt', validateDebt, (body) => ({
    name: body.name.trim(),
    direction: body.direction,
    amount: Number(body.amount),
    dueDate: body.dueDate || null,
    notes: typeof body.notes === 'string' ? body.notes.trim() : '',
  })),
};

export const cashSafe = {
  accounts: async (req, res) => {
    const [accounts, records] = await Promise.all([
      AccountingAccount.find({ type: { $in: ['cash', 'safe'] } }).lean(),
      AccountingTransaction.aggregate([
      { $match: { account: { $in: ['cash', 'safe'] } } },
      { $group: { _id: { account: '$account', direction: '$direction' }, total: { $sum: '$amount' } } },
      ]),
    ]);
    const balance = (account) => (accounts.find((item) => item.type === account)?.openingBalance || 0) + records
      .filter((record) => record._id.account === account)
      .reduce((total, record) => total + (record._id.direction === 'in' ? record.total : -record.total), 0);
    res.json({ cash: balance('cash'), safe: balance('safe'), accounts });
  },
  record: async (req, res) => {
    const body = { ...requestBody(req.body), type: 'income', category: 'cash_management' };
    if (!['in', 'out'].includes(body.direction)) {
      return res.status(400).json({ message: 'Direction must be in or out' });
    }
    const error = validateTransaction({ ...body, type: body.direction === 'in' ? 'income' : 'expense' });
    if (error) return res.status(400).json({ message: error });
    const record = await AccountingTransaction.create({
      ...transactionFields({ ...body, type: body.direction === 'in' ? 'income' : 'expense' }, req.accountingUser),
      direction: body.direction,
    });
    await audit(req.accountingUser, 'create', 'cash_movement', record._id, record.toObject());
    res.status(201).json(record);
  },
};

export const accounts = async (req, res) => {
  const [accountsList, totals] = await Promise.all([
    AccountingAccount.find().sort({ type: 1 }).lean(),
    AccountingTransaction.aggregate([
      { $group: { _id: { account: '$account', direction: '$direction' }, total: { $sum: '$amount' } } },
    ]),
  ]);
  res.json(accountsList.map((account) => ({
    ...account,
    balance: account.openingBalance + totals
      .filter((row) => row._id.account === account.type)
      .reduce((total, row) => total + (row._id.direction === 'in' ? row.total : -row.total), 0),
  })));
};

export const reports = async (req, res) => {
  const byType = await AccountingTransaction.aggregate([
    { $group: { _id: { type: '$type', account: '$account' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { '_id.type': 1, '_id.account': 1 } },
  ]);
  res.json({ generatedAt: new Date().toISOString(), byType });
};

export const dailyClosings = {
  list: listRecords(AccountingDailyClosing),
  create: createRecord(AccountingDailyClosing, 'daily_closing', (body) => {
    if (!body.date || Number.isNaN(Date.parse(body.date))) return 'A valid closing date is required';
    if (![body.cashCounted, body.safeCounted].every((value) => Number.isFinite(Number(value)) && Number(value) >= 0)) {
      return 'Cash and safe counts must be non-negative amounts';
    }
    return null;
  }, (body, user) => ({
    date: body.date,
    cashCounted: Number(body.cashCounted),
    safeCounted: Number(body.safeCounted),
    notes: typeof body.notes === 'string' ? body.notes.trim() : '',
    createdBy: user._id,
  })),
};

export const withdrawals = {
  list: listRecords(AccountingOwnerWithdrawal),
  create: createRecord(AccountingOwnerWithdrawal, 'owner_withdrawal', (body) => (
    Number.isFinite(Number(body.amount)) && Number(body.amount) > 0 && typeof body.description === 'string' && body.description.trim()
      ? null
      : 'A description and positive amount are required'
  ), (body, user) => ({
    amount: Number(body.amount),
    description: body.description.trim(),
    transactionDate: body.transactionDate || new Date(),
    createdBy: user._id,
  })),
};

export const landlordTransactions = {
  list: listRecords(AccountingLandlordTransaction),
  create: createRecord(AccountingLandlordTransaction, 'landlord_transaction', (body) => {
    if (!['in', 'out'].includes(body.direction)) return 'Direction must be in or out';
    if (!Number.isFinite(Number(body.amount)) || Number(body.amount) <= 0) return 'Amount must be greater than zero';
    if (typeof body.description !== 'string' || !body.description.trim()) return 'Description is required';
    return null;
  }, (body, user) => ({
    amount: Number(body.amount),
    direction: body.direction,
    description: body.description.trim(),
    transactionDate: body.transactionDate || new Date(),
    createdBy: user._id,
  })),
};

export const inventoryValuations = {
  list: listRecords(AccountingInventoryValuation),
  create: createRecord(AccountingInventoryValuation, 'inventory_valuation', (body) => {
    if (typeof body.description !== 'string' || !body.description.trim()) return 'Description is required';
    if (![body.quantity, body.unitValue].every((value) => Number.isFinite(Number(value)) && Number(value) >= 0)) {
      return 'Quantity and unit value must be non-negative';
    }
    return null;
  }, (body) => ({
    description: body.description.trim(),
    quantity: Number(body.quantity),
    unitValue: Number(body.unitValue),
    valuationDate: body.valuationDate || new Date(),
    notes: typeof body.notes === 'string' ? body.notes.trim() : '',
  })),
};

export const auditLogs = async (req, res) => {
  res.json(await AccountingAuditLog.find().sort({ createdAt: -1 }).limit(200).lean());
};
