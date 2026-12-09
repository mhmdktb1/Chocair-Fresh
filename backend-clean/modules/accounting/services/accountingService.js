import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AccountingUser, AccountingAccount, AccountingAuditLog } from '../models/accountingModels.js';

let accountingSetup;

const requiredValue = (name) => {
  const value = process.env[name];
  if (!value) throw Object.assign(new Error(`${name} is not configured`), { status: 503 });
  return value;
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

const configuredUsers = () => {
  const users = [1, 2, 3].map((number) => ({
    username: requiredValue(`ACCOUNTING_USER_${number}_USERNAME`).trim().toLowerCase(),
    password: requiredValue(`ACCOUNTING_USER_${number}_PASSWORD`),
    displayName: process.env[`ACCOUNTING_USER_${number}_NAME`]?.trim() || `Accounting User ${number}`,
  }));
  if (new Set(users.map(({ username }) => username)).size !== 3) {
    throw Object.assign(new Error('Accounting usernames must be unique'), { status: 503 });
  }
  if (users.some(({ username }) => username.length === 0)) {
    throw Object.assign(new Error('Accounting usernames must not be empty'), { status: 503 });
  }
  if (users.some(({ password }) => password.length < 12)) {
    throw Object.assign(new Error('Accounting passwords must be at least 12 characters'), { status: 503 });
  }
  if (new Set(users.map(({ password }) => password)).size !== 3) {
    throw Object.assign(new Error('Each accounting user must have a unique password'), { status: 503 });
  }
  return users;
};

const initializeAccountingSetup = async () => {
  const users = configuredUsers();
  const usernames = users.map(({ username }) => username);
  await AccountingUser.updateMany({ username: { $nin: usernames } }, { $set: { active: false } });
  for (const user of users) {
    await AccountingUser.updateOne(
      { username: user.username },
      {
        $set: {
          passwordHash: await bcrypt.hash(user.password, 12),
          displayName: user.displayName,
          role: 'accounting_admin',
          active: true,
        },
        $setOnInsert: { username: user.username },
      },
      { upsert: true, runValidators: true },
    );
  }
  for (const [type, name] of [['cash', 'Cash'], ['safe', 'Safe'], ['bank', 'Bank']]) {
    await AccountingAccount.updateOne({ type }, { $setOnInsert: { type, name, openingBalance: 0 } }, { upsert: true });
  }
};

export const ensureAccountingUsers = async () => {
  if (!accountingSetup) {
    accountingSetup = initializeAccountingSetup().catch((error) => {
      accountingSetup = null;
      throw error;
    });
  }
  return accountingSetup;
};

export const loginAccountingUser = async (username, password) => {
  await ensureAccountingUsers();
  const user = await AccountingUser.findOne({
    username: String(username).trim().toLowerCase(),
    active: true,
  }).select('+passwordHash');
  if (!user || !await bcrypt.compare(password, user.passwordHash)) {
    throw Object.assign(new Error('Invalid accounting credentials'), { status: 401 });
  }

  const token = jwt.sign(
    { sub: user._id.toString(), scope: 'accounting' },
    getAccountingJwtSecret(),
    { expiresIn: '12h', issuer: 'chocair-accounting' },
  );
  return {
    token,
    user: { id: user._id, username: user.username, displayName: user.displayName, role: user.role },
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
