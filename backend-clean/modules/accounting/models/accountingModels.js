import mongoose from 'mongoose';
import { CURRENCIES } from '../utils/money.js';

const { Schema } = mongoose;

export const PARTY_TYPES = ['wholesale', 'supplier', 'customer', 'employee', 'owner', 'landlord'];

export const LEDGERS = [
  'treasury', // cash in the treasury (signed)
  'register_out', // cash paid out of the daily register (counted back into daily sales)
  'register_in', // cash that entered the register but is not a sale (subtracted from daily sales)
  'register_float', // fixed cash that stays in the register
  'payable', // what we owe a supplier / wholesale market
  'receivable', // what a customer owes us
  'landlord', // signed: positive = landlord owes us, negative = we owe the landlord
  'purchases',
  'sales',
  'credit_sales',
  'expenses',
  'salary_paid',
  'owner_withdrawn',
];

export const OPERATION_TYPES = [
  'purchase',
  'supplier_payment',
  'expense',
  'customer_debt',
  'customer_payment',
  'employee_payment',
  'owner_withdrawal',
  'landlord_take',
  'landlord_settle',
  'landlord_offset',
  'landlord_rent',
  'electricity_bill',
  'daily_closing',
  'treasury_other',
  'register_float',
  'opening_balance',
  'stocktake',
];

const partySchema = new Schema({
  type: { type: String, required: true, enum: PARTY_TYPES },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  nameKey: { type: String, required: true },
  phone: { type: String, trim: true, default: '' },
  notes: { type: String, trim: true, default: '' },
  active: { type: Boolean, default: true },
  startMonth: { type: String, default: null },
  salaryCurrency: { type: String, enum: [...CURRENCIES, null], default: null },
  salaryHistory: { type: [{ _id: false, from: String, amount: Number }], default: [] },
}, { timestamps: true, collection: 'accounting_parties' });
partySchema.index({ type: 1, nameKey: 1 }, { unique: true });

const effectSchema = new Schema({
  ledger: { type: String, required: true, enum: LEDGERS },
  opType: { type: String, required: true },
  party: { type: Schema.Types.ObjectId, default: null },
  currency: { type: String, required: true, enum: CURRENCIES },
  amount: { type: Number, required: true },
  date: { type: String, required: true },
  category: { type: String, default: '' },
}, { _id: false });

const operationSchema = new Schema({
  type: { type: String, required: true, enum: OPERATION_TYPES },
  date: { type: String, required: true },
  status: { type: String, enum: ['active', 'voided'], default: 'active' },
  summary: { type: String, required: true },
  note: { type: String, default: '' },
  party: { type: Schema.Types.ObjectId, default: null },
  partyName: { type: String, default: '' },
  currency: { type: String, enum: [...CURRENCIES, null], default: null },
  amount: { type: Number, default: null },
  payload: { type: Schema.Types.Mixed, default: {} },
  effects: { type: [effectSchema], default: [] },
  clientId: { type: String },
  accrualKey: { type: String },
  createdBy: { type: Schema.Types.ObjectId },
  createdByName: { type: String, default: '' },
  revisions: { type: [Schema.Types.Mixed], default: [] },
  voidedAt: { type: Date, default: null },
  voidedBy: { type: Schema.Types.ObjectId, default: null },
  voidReason: { type: String, default: '' },
}, { timestamps: true, collection: 'accounting_operations' });
operationSchema.index({ status: 1, date: -1 });
operationSchema.index({ type: 1, date: 1, status: 1 });
operationSchema.index({ 'effects.ledger': 1, 'effects.party': 1 });
operationSchema.index({ party: 1, date: -1 });
operationSchema.index({ clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } });
// One automatic accrual per key (e.g. rent:2026-12), even if it was later cancelled, so it can never be recreated twice.
operationSchema.index({ accrualKey: 1 }, { unique: true, partialFilterExpression: { accrualKey: { $type: 'string' } } });

const settingSchema = new Schema({
  key: { type: String, required: true, unique: true },
  value: { type: Schema.Types.Mixed, default: null },
}, { timestamps: true, collection: 'accounting_settings' });

const auditLogSchema = new Schema({
  actorId: { type: Schema.Types.ObjectId },
  actorName: { type: String, default: '' },
  action: { type: String, required: true },
  entity: { type: String, required: true },
  entityId: { type: String, default: '' },
  details: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true, collection: 'accounting_audit_logs' });

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

export const AccountingParty = model('AccountingParty', partySchema);
export const AccountingOperation = model('AccountingOperation', operationSchema);
export const AccountingSetting = model('AccountingSetting', settingSchema);
export const AccountingAuditLog = model('AccountingAuditLog', auditLogSchema);
