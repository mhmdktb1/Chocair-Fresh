import { AccountingOperation } from '../models/accountingModels.js';
import { CURRENCIES, toMajor } from '../utils/money.js';
import { getAnalytics } from './analyticsService.js';
import { getLandlordAccount } from './landlordService.js';
import { landlordComponents } from './balanceService.js';
import { presentOperation } from './presenters.js';
import { need } from '../utils/errors.js';

const LEDGERS = {
  purchases: ['purchases'],
  sales: ['sales', 'credit_sales'],
  treasury: ['treasury'],
  landlord: ['landlord'],
};

export const getSummary = async ({ section, from, to }) => {
  need(['customers', ...Object.keys(LEDGERS)].includes(section), 'القسم غير صالح');
  const report = await getAnalytics({ from, to, group: 'day', compare: section === 'sales' });
  if (section === 'customers') return { report, days: [] };

  const { from: start, to: end } = report.range;
  const match = { ledger: { $in: LEDGERS[section] }, date: { $gte: start, $lte: end } };
  const query = { status: 'active', effects: { $elemMatch: match } };
  if (section === 'sales') {
    query.$or = [
      { effects: { $elemMatch: match } },
      { type: 'daily_closing', date: { $gte: start, $lte: end } },
    ];
    delete query.effects;
  }
  if (section === 'landlord') {
    query.$or = [
      { effects: { $elemMatch: match } },
      { type: 'electricity_bill', 'payload.month': { $gte: start.slice(0, 7), $lte: end.slice(0, 7) } },
    ];
    delete query.effects;
  }
  const [operations, landlordAccount] = await Promise.all([
    AccountingOperation.find(query).sort({ date: 1, createdAt: 1 }).lean(),
    section === 'landlord' ? getLandlordAccount() : null,
  ]);
  const closed = new Set(operations.filter((op) => op.type === 'daily_closing').map((op) => op.date));
  const days = new Map();
  const totals = Object.fromEntries(CURRENCIES.map((currency) => [currency, {
    rentAccrued: 0, rentPaid: 0, rentOffset: 0, given: 0, electricityTotal: 0, electricityShare: 0,
  }]));
  const push = (date, op, effects) => {
    if (!days.has(date)) days.set(date, []);
    days.get(date).push({ ...presentOperation(op, new Map()), matchingEffects: effects.map((effect) => ({
      ledger: effect.ledger, category: effect.category, currency: effect.currency,
      amount: toMajor(effect.amount, effect.currency),
    })) });
  };
  operations.forEach((op) => {
    const grouped = new Map();
    op.effects.filter((effect) => LEDGERS[section].includes(effect.ledger) && effect.date >= start && effect.date <= end)
      .filter((effect) => section !== 'sales' || effect.ledger !== 'credit_sales' || closed.has(effect.date))
      .forEach((effect) => {
        if (!grouped.has(effect.date)) grouped.set(effect.date, []);
        grouped.get(effect.date).push(effect);
        if (section === 'landlord') {
          const t = totals[effect.currency];
          if (op.type === 'landlord_rent' && effect.category === 'rent') t.rentAccrued -= effect.amount;
          if (op.type === 'landlord_take') {
            t.given += effect.amount;
            if (effect.category === 'rent') t.rentPaid += effect.amount;
          }
          if (op.type === 'landlord_offset' && effect.category === 'rent') t.rentOffset += effect.amount;
          if (op.type === 'electricity_bill' && effect.category === 'electricity') t.electricityShare += effect.amount;
        }
      });
    if (section === 'sales' && op.type === 'daily_closing' && !grouped.has(op.date)) grouped.set(op.date, []);
    if (section === 'landlord' && op.type === 'electricity_bill') {
      const date = `${op.payload.month}-01`;
      if (date >= start && date <= end) {
        const currency = op.currency;
        totals[currency].electricityTotal += Math.round(op.payload.total * (currency === 'USD' ? 100 : 1));
        if (!grouped.has(date)) grouped.set(date, []);
      }
    }
    grouped.forEach((effects, date) => push(date, op, effects));
  });
  const landlordTotals = Object.fromEntries(CURRENCIES.map((currency) => [currency,
    Object.fromEntries(Object.entries(totals[currency]).map(([key, amount]) => [key, toMajor(amount, currency)])),
  ]));
  const components = landlordAccount?.party ? await landlordComponents(landlordAccount.party.id, { dateTo: end }) : null;
  const landlordOwed = Object.fromEntries(CURRENCIES.map((currency) => {
    const block = components?.[currency];
    const values = block ? ['rent', 'loan', 'electricity', 'opening'].map((key) => block[key]) : [];
    return [currency, {
      owesUs: toMajor(values.reduce((sum, value) => sum + Math.max(value, 0), 0), currency),
      weOwe: toMajor(values.reduce((sum, value) => sum + Math.max(-value, 0), 0), currency),
    }];
  }));
  return {
    report,
    days: [...days.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, entries]) => ({ date, entries })),
    ...(section === 'landlord' ? { landlordTotals, landlordOwed, currentLandlordBalance: landlordAccount.balance } : {}),
  };
};
