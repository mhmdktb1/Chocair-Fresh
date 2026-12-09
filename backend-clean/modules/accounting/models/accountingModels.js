import mongoose from 'mongoose';
import accountingConnection from '../config/accountingDb.js';

const { Schema } = mongoose;

const accountingUserSchema = new Schema({
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  displayName: { type: String, required: true, trim: true },
  role: { type: String, required: true, enum: ['accounting_admin'], default: 'accounting_admin' },
  authMethod: { type: String, required: true, enum: ['store_admin_sso'], default: 'store_admin_sso' },
  sourceAdminId: { type: String, default: null },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'accounting_users' });
accountingUserSchema.index(
  { sourceAdminId: 1 },
  { unique: true, partialFilterExpression: { sourceAdminId: { $type: 'string' } } },
);

const transactionSchema = new Schema({
  type: { type: String, required: true, enum: ['income', 'expense', 'adjustment'] },
  category: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, min: 0.01 },
  account: { type: String, required: true, enum: ['cash', 'safe', 'bank'] },
  direction: { type: String, required: true, enum: ['in', 'out'] },
  transactionDate: { type: Date, required: true, default: Date.now },
  counterparty: { type: String, trim: true, default: '' },
  createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'AccountingUser' },
}, { timestamps: true, collection: 'accounting_transactions' });

const accountSchema = new Schema({
  type: { type: String, required: true, enum: ['cash', 'safe', 'bank'], unique: true },
  name: { type: String, required: true, trim: true },
  openingBalance: { type: Number, min: 0, default: 0 },
}, { timestamps: true, collection: 'accounting_accounts' });

const partySchema = new Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: '' },
  email: { type: String, trim: true, lowercase: true, default: '' },
  notes: { type: String, trim: true, default: '' },
  active: { type: Boolean, default: true },
}, { timestamps: true });

const employeeSchema = new Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: '' },
  position: { type: String, trim: true, default: '' },
  salary: { type: Number, min: 0, default: 0 },
  notes: { type: String, trim: true, default: '' },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'accounting_employees' });

const debtSchema = new Schema({
  name: { type: String, required: true, trim: true },
  direction: { type: String, required: true, enum: ['owed_to_us', 'we_owe'] },
  amount: { type: Number, required: true, min: 0.01 },
  dueDate: { type: Date, default: null },
  status: { type: String, enum: ['open', 'paid'], default: 'open' },
  notes: { type: String, trim: true, default: '' },
}, { timestamps: true, collection: 'accounting_debts' });

const dailyClosingSchema = new Schema({
  date: { type: Date, required: true },
  cashCounted: { type: Number, required: true, min: 0 },
  safeCounted: { type: Number, required: true, min: 0 },
  notes: { type: String, trim: true, default: '' },
  createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'AccountingUser' },
}, { timestamps: true, collection: 'accounting_daily_closings' });

const ownerWithdrawalSchema = new Schema({
  amount: { type: Number, required: true, min: 0.01 },
  description: { type: String, required: true, trim: true },
  transactionDate: { type: Date, required: true, default: Date.now },
  createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'AccountingUser' },
}, { timestamps: true, collection: 'accounting_owner_withdrawals' });

const landlordTransactionSchema = new Schema({
  amount: { type: Number, required: true, min: 0.01 },
  direction: { type: String, required: true, enum: ['in', 'out'] },
  description: { type: String, required: true, trim: true },
  transactionDate: { type: Date, required: true, default: Date.now },
  createdBy: { type: Schema.Types.ObjectId, required: true, ref: 'AccountingUser' },
}, { timestamps: true, collection: 'accounting_landlord_transactions' });

const inventoryValuationSchema = new Schema({
  description: { type: String, required: true, trim: true },
  quantity: { type: Number, required: true, min: 0 },
  unitValue: { type: Number, required: true, min: 0 },
  valuationDate: { type: Date, required: true, default: Date.now },
  notes: { type: String, trim: true, default: '' },
}, { timestamps: true, collection: 'accounting_inventory_valuations' });

const auditLogSchema = new Schema({
  actorId: { type: Schema.Types.ObjectId, required: true },
  actorName: { type: String, required: true },
  action: { type: String, required: true },
  entity: { type: String, required: true },
  entityId: { type: String, default: '' },
  details: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true, collection: 'accounting_audit_logs' });

const model = (name, schema, collection) => accountingConnection.models[name]
  || accountingConnection.model(name, schema, collection);

export const AccountingUser = model('AccountingUser', accountingUserSchema, 'accounting_users');
export const AccountingTransaction = model('AccountingTransaction', transactionSchema, 'accounting_transactions');
export const AccountingAccount = model('AccountingAccount', accountSchema, 'accounting_accounts');
export const AccountingSupplier = model('AccountingSupplier', partySchema, 'accounting_suppliers');
export const AccountingCustomer = model('AccountingCustomer', partySchema.clone(), 'accounting_customers');
export const AccountingEmployee = model('AccountingEmployee', employeeSchema, 'accounting_employees');
export const AccountingDebt = model('AccountingDebt', debtSchema, 'accounting_debts');
export const AccountingDailyClosing = model('AccountingDailyClosing', dailyClosingSchema, 'accounting_daily_closings');
export const AccountingOwnerWithdrawal = model('AccountingOwnerWithdrawal', ownerWithdrawalSchema, 'accounting_owner_withdrawals');
export const AccountingLandlordTransaction = model('AccountingLandlordTransaction', landlordTransactionSchema, 'accounting_landlord_transactions');
export const AccountingInventoryValuation = model('AccountingInventoryValuation', inventoryValuationSchema, 'accounting_inventory_valuations');
export const AccountingAuditLog = model('AccountingAuditLog', auditLogSchema, 'accounting_audit_logs');
