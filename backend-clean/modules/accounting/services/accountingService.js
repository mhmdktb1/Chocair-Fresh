import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import {
  AccountingUser, AccountingTransaction, AccountingAccount, AccountingSupplier,
  AccountingCustomer, AccountingEmployee, AccountingDebt, AccountingDailyClosing,
  AccountingOwnerWithdrawal, AccountingLandlordTransaction, AccountingInventoryValuation,
  AccountingAuditLog,
} from '../models/accountingModels.js';

export const getAccountingUsersForBootstrap = () => {
  const configured = [1, 2, 3].map((n) => ({
    username: process.env[`ACCOUNTING_USER_${n}_USERNAME`],
    password: process.env[`ACCOUNTING_USER_${n}_PASSWORD`],
    displayName: process.env[`ACCOUNTING_USER_${n}_NAME`] || `Accounting User ${n}`,
  })).filter((u) => u.username && u.password);

  if (configured.length) return configured;
  if (process.env.NODE_ENV === 'production') return [];
  return [
    { username: 'accounting1', password: 'Accounts@2026!', displayName: 'Accounting User 1' },
    { username: 'accounting2', password: 'Accounts@2026!', displayName: 'Accounting User 2' },
    { username: 'accounting3', password: 'Accounts@2026!', displayName: 'Accounting User 3' },
  ];
};

export const ensureAccountingUsers = async () => {
  for (const config of getAccountingUsersForBootstrap()) {
    const existing = await AccountingUser.findOne({ username: config.username.toLowerCase() }).select('+passwordHash');
    if (!existing) {
      await AccountingUser.create({
        username: config.username.toLowerCase(),
        passwordHash: await bcrypt.hash(config.password, 12),
        displayName: config.displayName,
        role: 'accounting_admin',
      });
    }
  }
};

export const loginAccountingUser = async (username, password) => {
  await ensureAccountingUsers();
  const user = await AccountingUser.findOne({ username: String(username).trim().toLowerCase() }).select('+passwordHash');
  if (!user || !user.active) throw Object.assign(new Error('Invalid accounting credentials'), { status: 401 });
  if (!await bcrypt.compare(password, user.passwordHash)) throw Object.assign(new Error('Invalid accounting credentials'), { status: 401 });

  const secret = process.env.ACCOUNTING_JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') throw Object.assign(new Error('Accounting authentication is not configured'), { status: 503 });
  const token = jwt.sign({ id: user._id.toString(), scope: 'accounting' }, secret || 'isolated_accounting_development_secret', { expiresIn: '12h' });
  return { token, user: { id: user._id, username: user.username, displayName: user.displayName, role: user.role } };
};

export const issueAdminAccountingSession = async (adminUser) => {
  const secret = process.env.ACCOUNTING_JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') throw Object.assign(new Error('Accounting authentication is not configured'), { status: 503 });

  let user = await AccountingUser.findById(adminUser._id);
  if (!user) {
    const baseUsername = `admin_${String(adminUser.phone || adminUser._id).replace(/[^a-z0-9]/gi, '').toLowerCase()}`;
    user = await AccountingUser.create({
      _id: adminUser._id,
      username: baseUsername,
      passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 12),
      displayName: adminUser.name || 'Administrator',
      role: 'accounting_admin',
    });
  }

  const token = jwt.sign({ id: user._id.toString(), scope: 'accounting' }, secret || 'isolated_accounting_development_secret', { expiresIn: '12h' });
  return { token, user: { id: user._id, username: user.username, displayName: user.displayName, role: user.role } };
};

export const audit = async (req, action, entity, entityId, details) => {
  await AccountingAuditLog.create({
    actorId: req.accountingUser?._id,
    actorName: req.accountingUser?.displayName,
    action, entity, entityId, details,
  });
};

export const AccountingModels = {
  transactions: AccountingTransaction,
  purchases: AccountingTransaction,
  accounts: AccountingAccount,
  suppliers: AccountingSupplier,
  customers: AccountingCustomer,
  employees: AccountingEmployee,
  debts: AccountingDebt,
  closings: AccountingDailyClosing,
  withdrawals: AccountingOwnerWithdrawal,
  landlord: AccountingLandlordTransaction,
  inventory: AccountingInventoryValuation,
};
