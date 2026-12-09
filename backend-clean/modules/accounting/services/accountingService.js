import { AccountingAccount, AccountingAuditLog } from '../models/accountingModels.js';

let accountingAccountsSetup;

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

export const audit = async (adminUser, action, entity, entityId, details) => {
  await AccountingAuditLog.create({
    actorId: adminUser._id,
    actorName: adminUser.name || 'Administrator',
    action,
    entity,
    entityId: String(entityId || ''),
    details,
  });
};
