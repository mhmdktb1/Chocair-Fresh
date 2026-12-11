import { AccountingOperation, AccountingParty } from '../models/accountingModels.js';
import { CURRENCIES, toMajor } from '../utils/money.js';
import { addDays, isValidDate, monthOf, monthsBetween, monthRange, todayLocal } from '../utils/dates.js';
import { need } from '../utils/errors.js';
import { COMPONENT_LABEL, componentOf } from '../utils/landlord.js';
import { landlordComponents, salaryForMonth, sumEffects } from './balanceService.js';

const MAX_DAYS = 1100;

const weekStart = (date) => {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() - ((parsed.getUTCDay() + 6) % 7));
  return parsed.toISOString().slice(0, 10);
};

const daysBetween = (from, to) => Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000) + 1;

export const chooseGroup = (from, to, requested) => {
  if (['day', 'week', 'month'].includes(requested)) return requested;
  const days = daysBetween(from, to);
  if (days <= 62) return 'day';
  if (days <= 200) return 'week';
  return 'month';
};

const bucketOf = (date, group) => {
  if (group === 'month') return date.slice(0, 7);
  if (group === 'week') return weekStart(date);
  return date;
};

const bucketKeys = (from, to, group) => {
  if (group === 'month') return monthsBetween(monthOf(from), monthOf(to));
  const keys = [];
  let cursor = group === 'week' ? weekStart(from) : from;
  const step = group === 'week' ? 7 : 1;
  while (cursor <= to) {
    keys.push(cursor);
    cursor = addDays(cursor, step);
  }
  return keys;
};

const blankFigures = () => ({
  sales: 0,
  creditSales: 0,
  collections: 0,
  purchases: 0,
  purchasePaidRegister: 0,
  purchasePaidTreasury: 0,
  supplierPayRegister: 0,
  supplierPayTreasury: 0,
  expenses: 0,
  salariesPaid: 0,
  salariesAccrued: 0,
  ownerWithdrawals: 0,
  treasuryIn: 0,
  treasuryOut: 0,
  registerOut: 0,
  registerIn: 0,
});

const add = (map, key, amount) => { map.set(key, (map.get(key) || 0) + amount); };

const sortedList = (map, labelOf, currency) => [...map.entries()]
  .map(([key, total]) => ({ key, label: labelOf(key), total: toMajor(total, currency) }))
  .filter((row) => row.total !== 0)
  .sort((a, b) => b.total - a.total);

const loadRows = (from, to) => AccountingOperation.aggregate([
  { $match: { status: 'active' } },
  { $unwind: '$effects' },
  { $match: { 'effects.date': { $gte: from, $lte: to } } },
  {
    $project: {
      _id: 0,
      opId: '$_id',
      date: '$effects.date',
      ledger: '$effects.ledger',
      opType: '$effects.opType',
      party: '$effects.party',
      currency: '$effects.currency',
      amount: '$effects.amount',
      category: '$effects.category',
    },
  },
]);

const accruedSalaries = (parties, from, to) => {
  const items = [];
  parties.filter((party) => party.type === 'employee').forEach((party) => {
    const currency = party.salaryCurrency || 'USD';
    const start = party.startMonth || monthOf(from);
    const last = monthOf(to);
    if (start > last) return;
    monthsBetween(start, last).forEach((month) => {
      const date = `${month}-01`;
      if (date < from || date > to) return;
      const amount = salaryForMonth(party, month);
      if (amount) items.push({ party: String(party._id), currency, date, amount });
    });
  });
  return items;
};

const stocktakeByDate = (stocktakes) => {
  const map = new Map();
  stocktakes.forEach((op) => { if (!map.has(op.date)) map.set(op.date, op.payload?.inventory || {}); });
  return map;
};

const profitFor = (currency, t, inventory, from, to, latest) => {
  const opex = t.expenses + t.salariesAccrued;
  const revenue = t.sales;
  const estimate = {
    supported: revenue > 0 || t.purchases > 0,
    revenue,
    cogs: t.purchases,
    opex,
    profit: revenue - t.purchases - opex,
    margin: revenue > 0 ? (revenue - t.purchases - opex) / revenue : null,
  };
  const openingDate = addDays(from, -1);
  const opening = inventory.get(openingDate);
  const closing = inventory.get(to);
  const hasBoth = opening && closing && opening[currency] !== undefined && closing[currency] !== undefined;
  let adjusted;
  if (hasBoth) {
    const minorOf = (value) => Math.round(value * (currency === 'USD' ? 100 : 1));
    const cogs = minorOf(opening[currency]) + t.purchases - minorOf(closing[currency]);
    const profit = revenue - cogs - opex;
    adjusted = {
      available: true,
      openingInventory: opening[currency],
      closingInventory: closing[currency],
      cogs: toMajor(cogs, currency),
      profit: toMajor(profit, currency),
      margin: revenue > 0 ? profit / revenue : null,
    };
  } else {
    adjusted = {
      available: false,
      needed: { openingDate, closingDate: to },
      haveOpening: Boolean(opening),
      haveClosing: Boolean(closing),
      latest: latest || null,
    };
  }
  return {
    estimate: {
      supported: estimate.supported,
      revenue: toMajor(revenue, currency),
      cogs: toMajor(estimate.cogs, currency),
      opex: toMajor(opex, currency),
      profit: toMajor(estimate.profit, currency),
      margin: estimate.margin,
    },
    adjusted,
  };
};

const toMajorFigures = (figures, currency) => Object.fromEntries(Object.entries(figures).map(([key, value]) => [key, toMajor(value, currency)]));

// Everything about one period, computed from the same ledger effects the balances use.
export const computePeriod = async ({ from, to, group, withSeries = true }) => {
  const rows = await loadRows(from, to);
  const [parties, closings, stocktakes] = await Promise.all([
    AccountingParty.find({}).lean(),
    AccountingOperation.find({ type: 'daily_closing', status: 'active', date: { $gte: from, $lte: to } }).select('date').lean(),
    AccountingOperation.find({ type: 'stocktake', status: 'active' }).sort({ date: -1, createdAt: -1 }).lean(),
  ]);
  const names = new Map(parties.map((party) => [String(party._id), party.name]));
  const closedDates = new Set(closings.map((op) => op.date));
  const inventory = stocktakeByDate(stocktakes);
  const latestStocktake = stocktakes[0]?.date || null;
  const keys = bucketKeys(from, to, group);
  const landlord = parties.find((party) => party.type === 'landlord');

  const per = Object.fromEntries(CURRENCIES.map((currency) => [currency, {
    totals: blankFigures(),
    series: new Map(keys.map((key) => [key, { ...blankFigures(), landlordDelta: 0 }])),
    expenseCategories: new Map(),
    purchasesByParty: new Map(),
    ownerByParty: new Map(),
    salaryPaidByParty: new Map(),
    treasuryByType: new Map(),
    landlordByComponent: new Map(),
    unclosedCredit: 0,
    activeDates: new Set(),
  }]));

  const bump = (currency, date, key, amount) => {
    const entry = per[currency];
    entry.totals[key] += amount;
    const bucket = entry.series.get(bucketOf(date, group));
    if (bucket) bucket[key] += amount;
  };

  rows.forEach((row) => {
    const entry = per[row.currency];
    const a = row.amount;
    switch (row.ledger) {
      case 'sales': bump(row.currency, row.date, 'sales', a); break;
      case 'credit_sales':
        if (closedDates.has(row.date)) bump(row.currency, row.date, 'creditSales', a);
        else entry.unclosedCredit += a;
        entry.activeDates.add(row.date);
        break;
      case 'receivable': if (row.opType === 'customer_payment') bump(row.currency, row.date, 'collections', -a); break;
      case 'purchases':
        bump(row.currency, row.date, 'purchases', a);
        add(entry.purchasesByParty, String(row.party), a);
        break;
      case 'expenses':
        bump(row.currency, row.date, 'expenses', a);
        add(entry.expenseCategories, row.category || 'أخرى', a);
        break;
      case 'salary_paid':
        bump(row.currency, row.date, 'salariesPaid', a);
        add(entry.salaryPaidByParty, String(row.party), a);
        break;
      case 'owner_withdrawn':
        bump(row.currency, row.date, 'ownerWithdrawals', a);
        add(entry.ownerByParty, String(row.party), a);
        break;
      case 'treasury':
        bump(row.currency, row.date, a > 0 ? 'treasuryIn' : 'treasuryOut', Math.abs(a));
        add(entry.treasuryByType, row.opType, a);
        if (row.opType === 'purchase') bump(row.currency, row.date, 'purchasePaidTreasury', -a);
        if (row.opType === 'supplier_payment') bump(row.currency, row.date, 'supplierPayTreasury', -a);
        break;
      case 'register_out':
        bump(row.currency, row.date, 'registerOut', a);
        entry.activeDates.add(row.date);
        if (row.opType === 'purchase') bump(row.currency, row.date, 'purchasePaidRegister', a);
        if (row.opType === 'supplier_payment') bump(row.currency, row.date, 'supplierPayRegister', a);
        break;
      case 'register_in':
        bump(row.currency, row.date, 'registerIn', a);
        entry.activeDates.add(row.date);
        break;
      case 'landlord': {
        const component = componentOf(row.category);
        add(entry.landlordByComponent, component, a);
        const bucket = entry.series.get(bucketOf(row.date, group));
        if (bucket) bucket.landlordDelta += a;
        break;
      }
      default: break;
    }
  });

  const salaryItems = accruedSalaries(parties, from, to);
  salaryItems.forEach((item) => bump(item.currency, item.date, 'salariesAccrued', item.amount));

  const [treasuryBefore, landlordBefore, owed] = await Promise.all([
    sumEffects({ ledgers: ['treasury'], dateTo: addDays(from, -1) }),
    landlord ? landlordComponents(landlord._id, { dateTo: addDays(from, -1) }) : null,
    sumEffects({ ledgers: ['payable', 'receivable'], dateTo: to, groupBy: ['ledger', 'party', 'currency'] }),
  ]);
  const paidUntil = await sumEffects({ ledgers: ['salary_paid'], dateTo: to, groupBy: ['party', 'currency'] });

  const unclosedDays = [...new Set(CURRENCIES.flatMap((currency) => [...per[currency].activeDates]))]
    .filter((date) => !closedDates.has(date))
    .sort();

  const byCurrency = {};
  CURRENCIES.forEach((currency) => {
    const entry = per[currency];
    const t = entry.totals;
    const openingTreasury = treasuryBefore.filter((row) => row.currency === currency).reduce((sum, row) => sum + row.total, 0);
    const openingLandlord = landlordBefore?.[currency]?.net || 0;
    const series = [];
    let treasuryRunning = openingTreasury;
    let landlordRunning = openingLandlord;
    keys.forEach((key) => {
      const bucket = entry.series.get(key);
      treasuryRunning += bucket.treasuryIn - bucket.treasuryOut;
      landlordRunning += bucket.landlordDelta;
      const opex = bucket.expenses + bucket.salariesAccrued;
      series.push({
        key,
        sales: toMajor(bucket.sales, currency),
        creditSales: toMajor(bucket.creditSales, currency),
        cashSales: toMajor(bucket.sales - bucket.creditSales, currency),
        collections: toMajor(bucket.collections, currency),
        purchases: toMajor(bucket.purchases, currency),
        expenses: toMajor(opex, currency),
        profit: toMajor(bucket.sales - bucket.purchases - opex, currency),
        treasuryIn: toMajor(bucket.treasuryIn, currency),
        treasuryOut: toMajor(bucket.treasuryOut, currency),
        treasuryBalance: toMajor(treasuryRunning, currency),
        landlordBalance: toMajor(landlordRunning, currency),
      });
    });
    const hasData = Object.values(t).some(Boolean) || openingTreasury !== 0 || openingLandlord !== 0;
    const salaryAccruedByParty = new Map();
    salaryItems.filter((item) => item.currency === currency).forEach((item) => add(salaryAccruedByParty, item.party, item.amount));
    const employees = parties
      .filter((party) => party.type === 'employee' && (party.salaryCurrency || 'USD') === currency)
      .map((party) => {
        const id = String(party._id);
        const start = party.startMonth || monthOf(to);
        const accruedUntil = start <= monthOf(to)
          ? monthsBetween(start, monthOf(to)).filter((month) => `${month}-01` <= to).reduce((sum, month) => sum + salaryForMonth(party, month), 0)
          : 0;
        const paidTo = paidUntil.filter((row) => String(row.party) === id && row.currency === currency).reduce((sum, row) => sum + row.total, 0);
        return {
          id,
          name: party.name,
          accrued: toMajor(salaryAccruedByParty.get(id) || 0, currency),
          paid: toMajor(entry.salaryPaidByParty.get(id) || 0, currency),
          remaining: toMajor(accruedUntil - paidTo, currency),
        };
      })
      .filter((row) => row.accrued || row.paid || row.remaining);
    const outstanding = (ledger) => owed
      .filter((row) => row.ledger === ledger && row.currency === currency && row.total > 0)
      .map((row) => ({ id: String(row.party), label: names.get(String(row.party)) || '—', total: toMajor(row.total, currency) }))
      .sort((a, b) => b.total - a.total);
    const purchasesPaid = t.purchasePaidRegister + t.purchasePaidTreasury;
    byCurrency[currency] = {
      hasData,
      totals: toMajorFigures(t, currency),
      cashSales: toMajor(t.sales - t.creditSales, currency),
      unclosedCredit: toMajor(entry.unclosedCredit, currency),
      purchases: {
        total: toMajor(t.purchases, currency),
        paidAtPurchase: toMajor(purchasesPaid, currency),
        onCredit: toMajor(t.purchases - purchasesPaid, currency),
        paidFromRegister: toMajor(t.purchasePaidRegister, currency),
        paidFromTreasury: toMajor(t.purchasePaidTreasury, currency),
        supplierPayments: toMajor(t.supplierPayRegister + t.supplierPayTreasury, currency),
        supplierPaymentsRegister: toMajor(t.supplierPayRegister, currency),
        supplierPaymentsTreasury: toMajor(t.supplierPayTreasury, currency),
        bySupplier: sortedList(entry.purchasesByParty, (id) => names.get(id) || '—', currency),
        outstanding: outstanding('payable'),
      },
      customers: { collections: toMajor(t.collections, currency), outstanding: outstanding('receivable') },
      expenses: {
        operating: toMajor(t.expenses, currency),
        salariesAccrued: toMajor(t.salariesAccrued, currency),
        salariesPaid: toMajor(t.salariesPaid, currency),
        totalOperating: toMajor(t.expenses + t.salariesAccrued, currency),
        byCategory: sortedList(entry.expenseCategories, (key) => key, currency),
      },
      cash: {
        treasuryOpening: toMajor(openingTreasury, currency),
        treasuryIn: toMajor(t.treasuryIn, currency),
        treasuryOut: toMajor(t.treasuryOut, currency),
        treasuryClosing: toMajor(openingTreasury + t.treasuryIn - t.treasuryOut, currency),
        byType: sortedList(entry.treasuryByType, (key) => key, currency),
        registerPayouts: toMajor(t.registerOut, currency),
        registerReceipts: toMajor(t.registerIn, currency),
        ownerWithdrawals: toMajor(t.ownerWithdrawals, currency),
        byOwner: sortedList(entry.ownerByParty, (id) => names.get(id) || '—', currency),
      },
      landlord: {
        opening: toMajor(openingLandlord, currency),
        closing: toMajor(landlordRunning, currency),
        change: toMajor(landlordRunning - openingLandlord, currency),
        byComponent: [...entry.landlordByComponent.entries()].map(([key, total]) => ({ key, label: COMPONENT_LABEL[key], total: toMajor(total, currency) })),
      },
      employees,
      profit: profitFor(currency, t, inventory, from, to, latestStocktake),
      series: withSeries ? series : [],
    };
  });

  return {
    range: { from, to, group, days: daysBetween(from, to) },
    buckets: keys,
    byCurrency,
    unclosedDays,
    latestStocktake,
  };
};

const previousRange = (from, to) => {
  const days = daysBetween(from, to);
  return { from: addDays(from, -days), to: addDays(from, -1) };
};

const stocktakeIntervals = async () => {
  const stocktakes = await AccountingOperation.find({ type: 'stocktake', status: 'active' }).sort({ date: 1 }).select('date').lean();
  const dates = [...new Set(stocktakes.map((op) => op.date))];
  return dates.slice(1).map((date, index) => ({ from: addDays(dates[index], 1), to: date }));
};

export const getAnalytics = async ({ from, to, group, compare }) => {
  const today = todayLocal();
  const start = from || monthRange(monthOf(today)).from;
  const end = to || today;
  need(isValidDate(start) && isValidDate(end), 'التاريخ غير صالح');
  need(start <= end, 'تاريخ البداية بعد تاريخ النهاية');
  need(daysBetween(start, end) <= MAX_DAYS, 'الفترة طويلة جداً (3 سنوات كحد أقصى)');
  const chosen = chooseGroup(start, end, group);
  const current = await computePeriod({ from: start, to: end, group: chosen });
  let previous = null;
  if (compare) {
    const range = previousRange(start, end);
    const period = await computePeriod({ ...range, group: chosen, withSeries: false });
    previous = { range: period.range, byCurrency: Object.fromEntries(CURRENCIES.map((currency) => [currency, {
      sales: period.byCurrency[currency].totals.sales,
      purchases: period.byCurrency[currency].totals.purchases,
      expenses: period.byCurrency[currency].expenses.totalOperating,
      profit: period.byCurrency[currency].profit.estimate.profit,
    }])) };
  }
  return { ...current, previous, stocktakeIntervals: await stocktakeIntervals() };
};
