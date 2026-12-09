import jwt from 'jsonwebtoken';
import { AccountingUser, AccountingAccount, AccountingAuditLog } from '../models/accountingModels.js';

let accountingAccountsSetup;

const requiredValue = (name) => {
  const value = process.env[name];
  if (!value) throw Object.assign(new Error(`${name} is not configured`), { status: 503 });
  return value;
};

export const logAccountingJwtDiagnostics = (context) => {
  const secret = process.env.ACCOUNTING_JWT_SECRET;
  console.info(`[accounting-jwt:${context}]`, {
    configured: Boolean(secret),
    length: secret?.length || 0,
    service: process.env.RENDER_SERVICE_NAME
      || process.env.RENDER_SERVICE_ID
      || process.env.RENDER_EXTERNAL_HOSTNAME
      || 'unknown',
    environment: process.env.NODE_ENV || 'unknown',
  });
};

export const getAccountingJwtSecret = () => {
  const secret = requiredValue('ACCOUNTING_JWT_SECRET');
  if (secret.length < 32) {
    throw Object.assign(new Error('ACCOUNTING_JWT_SECRET must be at least 32 characters'), { status: 503 });
  }
  if (secret === process.env.JWT_SECRET) {
    throw Object.assign(new Error('ACCOUNTING_JWT_SECRET must be different from JWT_SECRET'), { status: 503 });
  }
  return secret;
};

const initializeAccountingAccounts = async () => {
  for (const [type, name] of [['cash', 'Cash'], ['safe', 'Safe'], ['bank', 'Bank']]) {
    await AccountingAccount.updateOne({ type }, { $setOnInsert: { type, name, openingBalance: 0 } }, { upsert: true });
  }
};

export const ensureAccountingAccounts = async () => {
  if (!accountingAccountsSetup) {
    accountingAccountsSetup = initializeAccountingAccounts().catch((error) => {
      accountingAccountsSetup = null;
      throw error;
    });
  }
  return accountingAccountsSetup;
};

export const issueStoreAdminAccountingSession = async (adminUser) => {
  await ensureAccountingAccounts();
  const sourceAdminId = String(adminUser._id);
  const username = `store-admin-${sourceAdminId.toLowerCase()}`;
  let user = await AccountingUser.findOne({ sourceAdminId });
  if (!user) user = await AccountingUser.findById(adminUser._id);
  if (!user) {
    try {
      user = await AccountingUser.findOneAndUpdate(
        { sourceAdminId },
        {
          $set: {
            displayName: adminUser.name || 'Store Administrator',
            role: 'accounting_admin',
            authMethod: 'store_admin_sso',
            active: true,
          },
          $setOnInsert: { username, sourceAdminId },
        },
        { new: true, upsert: true, runValidators: true },
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      user = await AccountingUser.findOne({ sourceAdminId });
      if (!user) throw error;
    }
  }
  if (user) {
    user.displayName = adminUser.name || 'Store Administrator';
    user.role = 'accounting_admin';
    user.authMethod = 'store_admin_sso';
    user.sourceAdminId = sourceAdminId;
    user.active = true;
    await user.save();
  }

  const token = jwt.sign(
    { sub: user._id.toString(), scope: 'accounting' },
    getAccountingJwtSecret(),
    { expiresIn: '4h', issuer: 'chocair-accounting' },
  );
  return {
    token,
    user: {
      id: user._id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      storeAdminId: sourceAdminId,
    },
  };
};

export const audit = async (accountingUser, action, entity, entityId, details) => {
  await AccountingAuditLog.create({
    actorId: accountingUser._id,
    actorName: accountingUser.displayName,
    action,
    entity,
    entityId: String(entityId || ''),
    details,
  });
};
