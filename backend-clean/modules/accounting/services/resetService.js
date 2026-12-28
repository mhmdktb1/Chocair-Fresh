import { AccountingOperation, AccountingSetting } from '../models/accountingModels.js';
import { addDays, monthOf, monthRange, todayLocal } from '../utils/dates.js';
import { need, withLock } from '../utils/errors.js';
import { getLandlordSettings, invalidateRentAccrualCache } from './landlordService.js';
import { audit, restoreDefaultParties } from './partyService.js';

export const resetAccounting = (confirmation, user) => {
  need(confirmation === 'حذف الحسابات', 'اكتب عبارة التأكيد لحذف الحسابات');
  return withLock(async () => {
    const nextRentMonth = monthOf(addDays(monthRange(monthOf(todayLocal())).to, 1));
    const settings = await getLandlordSettings();
    await audit(user, 'accounting.reset.started', 'accounting', 'books');
    await AccountingSetting.updateOne(
      { key: 'landlord' },
      { $set: { value: { ...settings, accrueFrom: nextRentMonth } } },
      { upsert: true },
    );
    invalidateRentAccrualCache();
    const operations = await AccountingOperation.deleteMany({});
    const parties = await restoreDefaultParties();
    await audit(user, 'accounting.reset.completed', 'accounting', 'books', {
      operations: operations.deletedCount, parties, nextRentMonth,
    });
    return { nextRentMonth };
  });
};
