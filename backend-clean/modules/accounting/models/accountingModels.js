import mongoose from 'mongoose';
import { accountingConnection } from '../config/accountingDb.js';

const timestamps = { timestamps: true, strict: true };
const money = { type: Number, default: 0, min: 0 };

const makeModel = (name, collection, schema) => {
  if (accountingConnection.models[name]) return accountingConnection.models[name];
  return accountingConnection.model(name, new mongoose.Schema(schema, { ...timestamps, collection }));
};

export const AccountingUser = makeModel('AccountingUser', 'accounting_users', {
  username: { type: String, required: true, unique: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  displayName: { type: String, required: true },
  role: { type: String, enum: ['accounting_admin'], default: 'accounting_admin' },
  active: { type: Boolean, default: true },
});

export const AccountingTransaction = makeModel('AccountingTransaction', 'accounting_transactions', {
  type: { type: String, enum: ['income', 'expense', 'opening', 'adjustment'], required: true },
  category: { type: String, required: true },
  description: { type: String, default: '' },
  amount: { ...money, required: true },
  account: { type: String, enum: ['cash', 'safe', 'bank'], default: 'cash' },
  direction: { type: String, enum: ['in', 'out'], required: true },
  partyType: String,
  partyId: mongoose.Schema.Types.ObjectId,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'AccountingUser' },
});

export const AccountingAccount = makeModel('AccountingAccount', 'accounting_accounts', {
  name: { type: String, required: true },
  type: { type: String, enum: ['cash', 'safe', 'bank'], required: true },
  balance: money,
});

export const AccountingSupplier = makeModel('AccountingSupplier', 'accounting_suppliers', {
  name: { type: String, required: true }, phone: String, address: String, balance: money,
  notes: String,
});

export const AccountingCustomer = makeModel('AccountingCustomer', 'accounting_customers', {
  name: { type: String, required: true }, phone: String, address: String, balance: money,
  notes: String,
});

export const AccountingEmployee = makeModel('AccountingEmployee', 'accounting_employees', {
  name: { type: String, required: true }, role: String, phone: String, salary: money,
  paidAmount: money, active: { type: Boolean, default: true },
});

export const AccountingDebt = makeModel('AccountingDebt', 'accounting_debts', {
  partyName: { type: String, required: true }, partyType: { type: String, enum: ['supplier', 'customer', 'other'], required: true },
  amount: { ...money, required: true }, remaining: money, dueDate: Date, status: { type: String, enum: ['open', 'partial', 'paid'], default: 'open' },
  notes: String,
});

export const AccountingDailyClosing = makeModel('AccountingDailyClosing', 'accounting_daily_closings', {
  date: { type: Date, required: true }, cashOpening: money, cashClosing: money,
  safeBalance: money, income: money, expense: money, notes: String, createdBy: mongoose.Schema.Types.ObjectId,
});

export const AccountingOwnerWithdrawal = makeModel('AccountingOwnerWithdrawal', 'accounting_owner_withdrawals', {
  amount: { ...money, required: true }, reason: String, account: { type: String, enum: ['cash', 'safe', 'bank'], default: 'cash' },
  createdBy: mongoose.Schema.Types.ObjectId,
});

export const AccountingLandlordTransaction = makeModel('AccountingLandlordTransaction', 'accounting_landlord_transactions', {
  type: { type: String, enum: ['rent', 'deposit', 'refund', 'other'], required: true }, amount: { ...money, required: true },
  description: String, dueDate: Date, paid: { type: Boolean, default: false },
});

export const AccountingInventoryValuation = makeModel('AccountingInventoryValuation', 'accounting_inventory_valuations', {
  name: { type: String, required: true }, quantity: { type: Number, default: 0 }, unitCost: money,
  totalValue: money, valuationDate: { type: Date, default: Date.now },
});

export const AccountingAuditLog = makeModel('AccountingAuditLog', 'accounting_audit_logs', {
  actorId: mongoose.Schema.Types.ObjectId, actorName: String, action: { type: String, required: true },
  entity: { type: String, required: true }, entityId: mongoose.Schema.Types.ObjectId, details: mongoose.Schema.Types.Mixed,
});
