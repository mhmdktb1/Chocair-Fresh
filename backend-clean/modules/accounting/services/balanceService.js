import mongoose from 'mongoose';
import { AccountingOperation } from '../models/accountingModels.js';
import { CURRENCIES, emptyMoney, toMajor } from '../utils/money.js';
import { fail } from '../utils/errors.js';
import { componentOf, emptyComponents } from '../utils/landlord.js';
import { monthsBetween, monthOf } from '../utils/dates.js';

export const toObjectId = (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) fail('معرّف غير صالح', 400);
  return new mongoose.Types.ObjectId(String(id));
};

// Every balance in the app is a sum over the effects of ACTIVE operations.
export const sumEffects = async ({
  ledgers,
  party,
  parties,
  currency,
  date,
  dateFrom,
  dateTo,
  opTypes,
  excludeOpId,
  groupBy = ['ledger', 'currency'],
} = {}) => {
  const effectMatch = {};
  if (ledgers) effectMatch['effects.ledger'] = { $in: ledgers };
  if (party) effectMatch['effects.party'] = toObjectId(party);
  if (parties) effectMatch['effects.party'] = { $in: parties.map(toObjectId) };
  if (currency) effectMatch['effects.currency'] = currency;
  if (opTypes) effectMatch['effects.opType'] = { $in: opTypes };
  if (date) effectMatch['effects.date'] = date;
  else if (dateFrom || dateTo) {
    effectMatch['effects.date'] = {
      ...(dateFrom ? { $gte: dateFrom } : {}),
      ...(dateTo ? { $lte: dateTo } : {}),
    };
  }
  const match = { status: 'active' };
  if (excludeOpId) match._id = { $ne: toObjectId(excludeOpId) };

  const rows = await AccountingOperation.aggregate([
    { $match: match },
    { $unwind: '$effects' },
    { $match: effectMatch },
    {
      $group: {
        _id: Object.fromEntries(groupBy.map((field) => [field, `$effects.${field}`])),
        total: { $sum: '$effects.amount' },
        count: { $sum: 1 },
      },
    },
  ]);
  return rows.map((row) => ({ ...row._id, total: row.total, count: row.count }));
};

export const minorByCurrency = (rows) => {
  const result = emptyMoney();
  rows.forEach((row) => { result[row.currency] += row.total; });
  return result;
};

export const majorByCurrency = (minor) => Object.fromEntries(
  CURRENCIES.map((currency) => [currency, toMajor(minor[currency] || 0, currency)]),
);

export const ledgerMinor = async (ledger, options = {}) => (
  minorByCurrency(await sumEffects({ ledgers: [ledger], ...options }))
);

export const treasuryMinor = (options = {}) => ledgerMinor('treasury', options);

export const registerFloatMinor = (options = {}) => ledgerMinor('register_float', options);

// What happened in the daily register on one business date (excluding one operation when editing).
export const registerDayMinor = async (date, excludeOpId) => {
  const rows = await sumEffects({ ledgers: ['register_out', 'register_in', 'credit_sales'], date, excludeOpId });
  return {
    payouts: minorByCurrency(rows.filter((row) => row.ledger === 'register_out')),
    receipts: minorByCurrency(rows.filter((row) => row.ledger === 'register_in')),
    newDebts: minorByCurrency(rows.filter((row) => row.ledger === 'credit_sales')),
  };
};

// Signed landlord balance split into its components (rent / loan / electricity / opening).
export const landlordComponents = async (partyId, { excludeOpId, dateTo } = {}) => {
  const result = { USD: emptyComponents(), LBP: emptyComponents() };
  const rows = await sumEffects({ party: partyId, ledgers: ['landlord'], excludeOpId, dateTo, groupBy: ['category', 'currency'] });
  rows.forEach((row) => {
    result[row.currency][componentOf(row.category)] += row.total;
    result[row.currency].net += row.total;
  });
  return result;
};

export const partyBalanceKey = (ledger, party, currency) => `${ledger}|${party}|${currency}`;

export const partyBalances = async (partyIds, excludeOpId) => {
  if (!partyIds.length) return new Map();
  const rows = await sumEffects({
    parties: partyIds,
    excludeOpId,
    ledgers: ['payable', 'receivable', 'landlord', 'salary_paid', 'owner_withdrawn'],
    groupBy: ['ledger', 'party', 'currency'],
  });
  return new Map(rows.map((row) => [partyBalanceKey(row.ledger, row.party, row.currency), row.total]));
};

export const outstanding = async (partyId, ledger, currency, excludeOpId) => {
  const balances = await partyBalances([partyId], excludeOpId);
  return balances.get(partyBalanceKey(ledger, partyId, currency)) || 0;
};

export const salaryForMonth = (party, month) => {
  const applicable = (party.salaryHistory || []).filter((entry) => entry.from <= month);
  return applicable.length ? applicable[applicable.length - 1].amount : 0;
};

// Salary accrues in full at the start of every month from the employee's start month.
export const employeeFigures = (party, paid, currentMonth) => {
  const currency = party.salaryCurrency || 'USD';
  const start = party.startMonth || currentMonth;
  const months = start <= currentMonth ? monthsBetween(start, currentMonth) : [];
  const accrued = months.reduce((total, month) => total + salaryForMonth(party, month), 0);
  const paidThisMonth = paid.byMonth[currentMonth] || 0;
  return {
    currency,
    monthlySalary: toMajor(salaryForMonth(party, currentMonth), currency),
    accrued: toMajor(accrued, currency),
    paid: toMajor(paid.total, currency),
    remaining: toMajor(accrued - paid.total, currency),
    paidThisMonth: toMajor(paidThisMonth, currency),
    remainingThisMonth: toMajor(salaryForMonth(party, currentMonth) - paidThisMonth, currency),
  };
};

export const employeePaidMap = async (partyIds) => {
  const result = new Map();
  if (!partyIds.length) return result;
  const rows = await sumEffects({ parties: partyIds, ledgers: ['salary_paid'], groupBy: ['party', 'date'] });
  rows.forEach((row) => {
    const key = String(row.party);
    const entry = result.get(key) || { total: 0, byMonth: {} };
    entry.total += row.total;
    const month = monthOf(row.date);
    entry.byMonth[month] = (entry.byMonth[month] || 0) + row.total;
    result.set(key, entry);
  });
  return result;
};
