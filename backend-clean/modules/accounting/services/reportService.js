import { AccountingOperation, AccountingParty } from '../models/accountingModels.js';
import { CURRENCIES, emptyMoney, toMajor } from '../utils/money.js';
import { addDays, monthOf, monthRange, todayLocal } from '../utils/dates.js';
import { need } from '../utils/errors.js';
import {
  majorByCurrency,
  minorByCurrency,
  registerDayMinor,
  registerFloatMinor,
  sumEffects,
  treasuryMinor,
} from './balanceService.js';
import { listParties } from './partyService.js';
import { listOperations, presentOperations, treasuryWarnings } from './operationService.js';
import { computePeriod } from './analyticsService.js';

const addMoney = (target, source) => {
  CURRENCIES.forEach((currency) => { target[currency] += source[currency] || 0; });
  return target;
};

const positive = (money) => Object.fromEntries(CURRENCIES.map((currency) => [currency, Math.max(money[currency] || 0, 0)]));

export const getOverview = async () => {
  const today = todayLocal();
  const month = monthRange(monthOf(today));
  const recentFrom = addDays(today, -14);
  const sparkFrom = addDays(today, -13);
  const [treasury, float, parties, monthRows, day, closing, activityRows, closingRows, lastClosings, recent, warnings, period, sparkRows] = await Promise.all([
    treasuryMinor(),
    registerFloatMinor(),
    listParties({}),
    sumEffects({ dateFrom: month.from, ledgers: ['sales', 'purchases', 'expenses', 'salary_paid', 'owner_withdrawn', 'credit_sales'] }),
    registerDayMinor(today),
    AccountingOperation.findOne({ type: 'daily_closing', status: 'active', date: today }),
    sumEffects({ dateFrom: recentFrom, ledgers: ['register_out', 'register_in', 'credit_sales'], groupBy: ['date'] }),
    AccountingOperation.find({ type: 'daily_closing', status: 'active', date: { $gte: recentFrom } }).select('date').lean(),
    AccountingOperation.find({ type: 'daily_closing', status: 'active' }).sort({ date: -1 }).limit(7),
    listOperations({ limit: 8 }),
    treasuryWarnings(),
    computePeriod({ from: month.from, to: today, group: 'day', withSeries: false }),
    sumEffects({ dateFrom: sparkFrom, ledgers: ['sales'], groupBy: ['date', 'currency'] }),
  ]);

  const sum = (types, balanceOf = (party) => party.balance) => types.reduce(
    (total, party) => addMoney(total, positive(balanceOf(party))),
    emptyMoney(),
  );
  const byType = (...types) => parties.filter((party) => types.includes(party.type));
  const owing = (list) => list.filter((party) => CURRENCIES.some((currency) => party.balance[currency] > 0));
  const monthMap = {};
  CURRENCIES.forEach((currency) => { monthMap[currency] = {}; });
  monthRows.forEach((row) => { monthMap[row.currency][row.ledger] = toMajor(row.total, row.currency); });

  const closed = new Set(closingRows.map((row) => row.date));
  const pendingDays = [...new Set(activityRows.map((row) => row.date))]
    .filter((date) => date < today && !closed.has(date))
    .sort()
    .reverse();

  const landlordNet = emptyMoney();
  byType('landlord').forEach((party) => addMoney(landlordNet, party.balance));
  const monthSummary = Object.fromEntries(CURRENCIES.map((currency) => {
    const data = period.byCurrency[currency];
    return [currency, {
      sales: data.totals.sales,
      purchases: data.totals.purchases,
      expenses: data.expenses.totalOperating,
      profit: data.profit.estimate.profit,
      hasData: data.hasData,
    }];
  }));
  const sparkline = Object.fromEntries(CURRENCIES.map((currency) => [currency, Array.from({ length: 14 }, (_, index) => {
    const date = addDays(sparkFrom, index);
    return { date, value: toMajor(sparkRows.filter((row) => row.currency === currency && row.date === date).reduce((total, row) => total + row.total, 0), currency) };
  })]));

  return {
    today,
    treasury: majorByCurrency(treasury),
    float: majorByCurrency(float),
    register: {
      payouts: majorByCurrency(day.payouts),
      receipts: majorByCurrency(day.receipts),
      newDebts: majorByCurrency(day.newDebts),
      closing: closing ? (await presentOperations([closing]))[0] : null,
    },
    pendingDays,
    customers: { total: sum(byType('customer')), count: owing(byType('customer')).length },
    suppliers: {
      total: sum(byType('wholesale', 'supplier')),
      wholesale: sum(byType('wholesale')),
      count: owing(byType('wholesale', 'supplier')).length,
    },
    landlord: landlordNet,
    employees: sum(byType('employee')),
    month: { from: month.from, to: month.to, figures: monthMap },
    monthSummary,
    sparkline,
    lastClosings: lastClosings.map((op) => ({ id: String(op._id), date: op.date, sales: Object.fromEntries(CURRENCIES.map((currency) => [currency, op.payload?.closing?.[currency]?.sales || 0])) })),
    recent: recent.operations,
    warnings,
  };
};

export const getTreasury = async ({ limit = 120 } = {}) => {
  const operations = await AccountingOperation.find({ status: 'active', 'effects.ledger': 'treasury' })
    .sort({ date: 1, createdAt: 1 })
    .lean();
  const running = emptyMoney();
  const lines = [];
  operations.forEach((op) => {
    op.effects.filter((e) => e.ledger === 'treasury').forEach((e) => {
      running[e.currency] += e.amount;
      lines.push({
        opId: String(op._id),
        date: op.date,
        type: op.type,
        summary: op.summary,
        note: op.note,
        currency: e.currency,
        amount: toMajor(e.amount, e.currency),
        balance: toMajor(running[e.currency], e.currency),
      });
    });
  });
  return { balance: majorByCurrency(running), total: lines.length, lines: lines.reverse().slice(0, Math.min(Number(limit) || 120, 500)) };
};

const nameMap = async (ids) => {
  const parties = ids.length ? await AccountingParty.find({ _id: { $in: ids } }).select('name').lean() : [];
  return new Map(parties.map((party) => [String(party._id), party.name]));
};

export const getReport = async ({ from, to }) => {
  need(from && to && from <= to, 'اختر فترة صحيحة');
  const range = { dateFrom: from, dateTo: to };
  const [totals, purchases, expenses, salaries, owners, treasury, closings] = await Promise.all([
    sumEffects({ ...range, ledgers: ['sales', 'credit_sales', 'purchases', 'expenses', 'salary_paid', 'owner_withdrawn'] }),
    sumEffects({ ...range, ledgers: ['purchases'], groupBy: ['party', 'currency'] }),
    sumEffects({ ...range, ledgers: ['expenses'], groupBy: ['category', 'currency'] }),
    sumEffects({ ...range, ledgers: ['salary_paid'], groupBy: ['party', 'currency'] }),
    sumEffects({ ...range, ledgers: ['owner_withdrawn'], groupBy: ['party', 'currency'] }),
    sumEffects({ ...range, ledgers: ['treasury'], groupBy: ['opType', 'currency'] }),
    AccountingOperation.find({ type: 'daily_closing', status: 'active', date: { $gte: from, $lte: to } }).sort({ date: 1 }).lean(),
  ]);
  const names = await nameMap([...new Set([...purchases, ...salaries, ...owners].map((row) => String(row.party)))]);
  const figure = (ledger) => majorByCurrency(minorByCurrency(totals.filter((row) => row.ledger === ledger)));
  const listBy = (rows, labelOf) => rows
    .map((row) => ({ label: labelOf(row), currency: row.currency, total: toMajor(row.total, row.currency) }))
    .sort((a, b) => b.total - a.total);
  return {
    from,
    to,
    sales: figure('sales'),
    creditSales: figure('credit_sales'),
    purchases: figure('purchases'),
    expenses: figure('expenses'),
    salaries: figure('salary_paid'),
    ownerWithdrawals: figure('owner_withdrawn'),
    purchasesByParty: listBy(purchases, (row) => names.get(String(row.party)) || '—'),
    expensesByCategory: listBy(expenses, (row) => row.category || 'أخرى'),
    salariesByEmployee: listBy(salaries, (row) => names.get(String(row.party)) || '—'),
    withdrawalsByOwner: listBy(owners, (row) => names.get(String(row.party)) || '—'),
    treasuryByType: treasury.map((row) => ({ type: row.opType, currency: row.currency, net: toMajor(row.total, row.currency) })),
    closings: closings.map((op) => ({
      id: String(op._id),
      date: op.date,
      sales: Object.fromEntries(CURRENCIES.map((currency) => [currency, op.payload?.closing?.[currency]?.sales || 0])),
    })),
  };
};

export const getCapital = async () => {
  const [treasury, parties, stocktakes] = await Promise.all([
    treasuryMinor(),
    listParties({}),
    AccountingOperation.find({ type: 'stocktake', status: 'active' }).sort({ date: -1, createdAt: -1 }).lean(),
  ]);
  const total = (types) => parties.filter((party) => types.includes(party.type)).reduce((sum, party) => (
    addMoney(sum, positive(party.balance))
  ), emptyMoney());
  const latest = stocktakes[0];
  const landlordNet = emptyMoney();
  parties.filter((party) => party.type === 'landlord').forEach((party) => addMoney(landlordNet, party.balance));
  const book = {};
  CURRENCIES.forEach((currency) => {
    const inventory = latest?.payload?.inventory?.[currency] || 0;
    const treasuryMajor = toMajor(treasury[currency], currency);
    const receivables = total(['customer'])[currency];
    const landlord = landlordNet[currency];
    const payables = total(['wholesale', 'supplier'])[currency];
    book[currency] = {
      treasury: treasuryMajor,
      receivables,
      landlord,
      payables,
      inventory,
      capital: treasuryMajor + receivables + landlord + inventory - payables,
    };
  });
  const history = stocktakes.map((op, index) => {
    const previous = stocktakes[index + 1];
    return {
      id: String(op._id),
      date: op.date,
      note: op.note,
      snapshot: op.payload?.snapshot || {},
      change: Object.fromEntries(CURRENCIES.map((currency) => [
        currency,
        previous ? (op.payload?.snapshot?.[currency]?.capital || 0) - (previous.payload?.snapshot?.[currency]?.capital || 0) : null,
      ])),
    };
  });
  return { book, lastStocktakeDate: latest?.date || null, history };
};
