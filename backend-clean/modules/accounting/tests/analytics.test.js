import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../../../server.js';
import { addDays, monthOf, monthRange, todayLocal } from '../utils/dates.js';

jest.setTimeout(120000);

const today = todayLocal();
const m1 = monthOf(addDays(`${monthOf(today)}-01`, -1));
const m2 = monthOf(addDays(`${m1}-01`, -1));
const m1Range = monthRange(m1);
const m1Day = (day) => `${m1}-${String(day).padStart(2, '0')}`;
const year = m1.slice(0, 4);

let mongoServer;
let token;
const ids = {};

const call = (method, path, body) => {
  const req = request(app)[method](`/api/accounting${path}`).set('Authorization', `Bearer ${token}`);
  return body === undefined ? req : req.send(body);
};
const record = async (type, data) => {
  const res = await call('post', '/operations', { type, data, clientId: randomUUID() });
  if (res.status !== 201) throw new Error(`${type} failed: ${res.status} ${res.body.message}`);
  return res.body;
};
const analytics = async (from, to, extra = '') => {
  const res = await call('get', `/analytics?from=${from}&to=${to}${extra}`);
  expect(res.status).toBe(200);
  return res.body;
};
const usd = (report) => report.byCurrency.USD;

beforeAll(async () => {
  const cachedBinary = fileURLToPath(new URL('../../../node_modules/.cache/mongodb-memory-server/mongod-x64-win32-6.0.14.exe', import.meta.url));
  if (existsSync(cachedBinary)) process.env.MONGOMS_SYSTEM_BINARY = cachedBinary;
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGO_URI = `${mongoServer.getUri()}analytics_test`;
  process.env.JWT_SECRET = 'store_auth_secret_used_only_for_test';
  await mongoose.connect(process.env.MONGO_URI);
  const admin = await mongoose.connection.collection('users').insertOne({ name: 'Store Admin', isAdmin: true });
  token = jwt.sign({ id: admin.insertedId }, process.env.JWT_SECRET);
  const parties = (await call('get', '/parties')).body;
  ids.anas = parties.find((party) => party.name === 'أنس').id;
  ids.landlord = parties.find((party) => party.type === 'landlord').id;
  const create = async (body) => (await call('post', '/parties', body)).body.id;
  ids.wholesale = await create({ type: 'wholesale', name: 'سوق الجملة' });
  ids.supplier = await create({ type: 'supplier', name: 'مورد' });
  ids.customer = await create({ type: 'customer', name: 'زبون' });
  ids.employee = await create({ type: 'employee', name: 'موظف', monthlySalary: 300, salaryCurrency: 'USD', startMonth: m1 });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('a complete month of real operations', () => {
  it('records the month', async () => {
    await record('opening_balance', { kind: 'treasury', currency: 'USD', amount: 5000, date: addDays(`${m1}-01`, -1) });
    await call('put', '/landlord/settings', { rentAmount: 500, rentFrom: m1, electricityShopPct: 60 });

    await record('purchase', { partyId: ids.wholesale, currency: 'USD', total: 400, paidNow: 0, date: m1Day(5) });
    await record('purchase', { partyId: ids.supplier, currency: 'USD', total: 200, paidNow: 200, source: 'register', date: m1Day(5) });
    await record('customer_debt', { partyId: ids.customer, currency: 'USD', amount: 100, date: m1Day(5) });
    await record('daily_closing', { date: m1Day(5), counted: { USD: 300 } });

    await record('expense', { category: 'نقل', currency: 'USD', amount: 50, source: 'treasury', date: m1Day(10) });
    await record('owner_withdrawal', { partyId: ids.anas, currency: 'USD', amount: 70, source: 'treasury', date: m1Day(10) });
    await record('supplier_payment', { partyId: ids.wholesale, currency: 'USD', amount: 400, source: 'treasury', date: m1Day(10) });
    await record('customer_payment', { partyId: ids.customer, currency: 'USD', amount: 100, date: m1Day(10) });
    await record('daily_closing', { date: m1Day(12), counted: { USD: 2000 } });

    await record('electricity_bill', { partyId: ids.landlord, month: m1, currency: 'USD', total: 100, source: 'treasury', date: m1Day(15) });
    await record('purchase', { partyId: ids.supplier, currency: 'USD', total: 150, paidNow: 0, date: m1Day(18) });
    await record('employee_payment', { partyId: ids.employee, amount: 100, source: 'treasury', date: m1Day(20) });
  });

  it('keeps sales, collections, purchases and payments separate with no double counting', async () => {
    const report = usd(await analytics(m1Range.from, m1Range.to));
    expect(report.totals.sales).toBe(2600);
    expect(report.totals.creditSales).toBe(100);
    expect(report.cashSales).toBe(2500);
    expect(report.customers.collections).toBe(100);
    expect(report.purchases).toMatchObject({
      total: 750,
      paidAtPurchase: 200,
      onCredit: 550,
      paidFromRegister: 200,
      paidFromTreasury: 0,
      supplierPayments: 400,
      supplierPaymentsTreasury: 400,
    });
    expect(report.purchases.bySupplier.map((row) => [row.label, row.total])).toEqual([['سوق الجملة', 400], ['مورد', 350]]);
    expect(report.purchases.outstanding).toEqual([{ id: ids.supplier, label: 'مورد', total: 150 }]);
  });

  it('counts rent, electricity share and salaries as operating costs but not owner withdrawals', async () => {
    const report = usd(await analytics(m1Range.from, m1Range.to));
    expect(report.expenses.operating).toBe(610);
    expect(report.expenses.byCategory.map((row) => [row.label, row.total])).toEqual([['إيجار', 500], ['كهرباء', 60], ['نقل', 50]]);
    expect(report.expenses.salariesAccrued).toBe(300);
    expect(report.expenses.salariesPaid).toBe(100);
    expect(report.expenses.totalOperating).toBe(910);
    expect(report.cash.ownerWithdrawals).toBe(70);
    expect(report.cash.byOwner).toEqual([expect.objectContaining({ label: 'أنس', total: 70 })]);
    expect(report.employees).toEqual([expect.objectContaining({ name: 'موظف', accrued: 300, paid: 100, remaining: 200 })]);
  });

  it('reports cash movement and the two-way landlord balance for the period', async () => {
    const report = usd(await analytics(m1Range.from, m1Range.to));
    expect(report.cash).toMatchObject({ treasuryOpening: 5000, treasuryIn: 2400, treasuryOut: 720, treasuryClosing: 6680 });
    expect(report.landlord).toMatchObject({ opening: 0, closing: -460, change: -460 });
    const lastBucket = (await analytics(m1Range.from, m1Range.to)).byCurrency.USD.series.at(-1);
    expect(lastBucket.treasuryBalance).toBe(6680);
    expect(lastBucket.landlordBalance).toBe(-460);
  });

  it('provides date-bound summaries and complete daily drill-down without counting settlements as sales or purchases', async () => {
    const summary = async (section, from = m1Range.from, to = m1Range.to) => {
      const response = await call('get', `/summaries/${section}?from=${from}&to=${to}`);
      expect(response.status).toBe(200);
      return response.body;
    };
    const purchases = await summary('purchases');
    expect(purchases.report.byCurrency.USD.purchases.total).toBe(750);
    expect(purchases.days.find((day) => day.date === m1Day(5)).entries).toHaveLength(2);
    expect(purchases.days.flatMap((day) => day.entries).map((entry) => entry.type)).toEqual(['purchase', 'purchase', 'purchase']);

    const sales = await summary('sales');
    expect(sales.report.byCurrency.USD.totals).toMatchObject({ sales: 2600, creditSales: 100 });
    expect(sales.days.flatMap((day) => day.entries).map((entry) => entry.type)).not.toContain('customer_payment');
    expect(sales.days.find((day) => day.date === m1Day(5)).entries.map((entry) => entry.type)).toContain('customer_debt');

    const beforePayment = await summary('customers', m1Day(5), m1Day(5));
    expect(beforePayment.report.byCurrency.USD.customers.outstanding).toEqual([expect.objectContaining({ id: ids.customer, total: 100 })]);
    expect((await summary('customers')).report.byCurrency.USD.customers.outstanding).toEqual([]);

    const treasury = await summary('treasury');
    expect(treasury.report.byCurrency.USD.cash).toMatchObject({ treasuryIn: 2400, treasuryOut: 720, treasuryClosing: 6680 });
    expect(treasury.days.find((day) => day.date === m1Day(10)).entries.map((entry) => entry.type)).toContain('customer_payment');

    const landlord = await summary('landlord');
    expect(landlord.landlordTotals.USD).toMatchObject({ rentAccrued: 500, electricityTotal: 100, electricityShare: 40 });
    expect(landlord.days.find((day) => day.date === m1Day(1)).entries.map((entry) => entry.type)).toContain('electricity_bill');
    expect(landlord.report.byCurrency.USD.landlord.closing).toBe(-460);
    expect(landlord.landlordOwed.USD).toEqual({ owesUs: 40, weOwe: 500 });
    expect((await call('get', `/summaries/sales?from=${m1Day(10)}&to=${m1Day(5)}`)).status).toBe(400);
  });

  it('shows an estimate, and refuses inventory-adjusted profit without inventory valuations', async () => {
    const report = usd(await analytics(m1Range.from, m1Range.to));
    expect(report.profit.estimate).toMatchObject({ supported: true, revenue: 2600, cogs: 750, opex: 910, profit: 940 });
    expect(report.profit.estimate.margin).toBeCloseTo(940 / 2600);
    expect(report.profit.adjusted.available).toBe(false);
    expect(report.profit.adjusted.needed).toEqual({ openingDate: addDays(m1Range.from, -1), closingDate: m1Range.to });
  });

  it('uses opening and closing inventory to compute cost of goods sold when both exist', async () => {
    await record('stocktake', { date: addDays(m1Range.from, -1), inventory: { USD: 1000 } });
    const half = usd(await analytics(m1Range.from, m1Range.to));
    expect(half.profit.adjusted.available).toBe(false);
    expect(half.profit.adjusted.haveOpening).toBe(true);
    expect(half.profit.adjusted.haveClosing).toBe(false);

    await record('stocktake', { date: m1Range.to, inventory: { USD: 1400 } });
    const full = await analytics(m1Range.from, m1Range.to);
    expect(usd(full).profit.adjusted).toMatchObject({ available: true, openingInventory: 1000, closingInventory: 1400, cogs: 350, profit: 1340 });
    expect(usd(full).profit.adjusted.margin).toBeCloseTo(1340 / 2600);
    expect(usd(full).profit.estimate.profit).toBe(940);
    expect(full.stocktakeIntervals).toEqual([{ from: addDays(m1Range.from, -1 + 1), to: m1Range.to }]);
  });
});

describe('periods, groupings and comparison', () => {
  it('daily buckets for a month add up to the totals', async () => {
    const report = await analytics(m1Range.from, m1Range.to);
    expect(report.range.group).toBe('day');
    expect(report.buckets).toHaveLength(Number(m1Range.to.slice(-2)));
    const series = usd(report).series;
    expect(series.reduce((total, row) => total + row.sales, 0)).toBe(2600);
    expect(series.reduce((total, row) => total + row.purchases, 0)).toBe(750);
    expect(series.find((row) => row.key === m1Day(12)).sales).toBe(2000);
    expect(series.reduce((total, row) => total + row.expenses, 0)).toBe(910);
  });

  it('monthly buckets for a year, and weekly buckets on request', async () => {
    const yearly = await analytics(`${year}-01-01`, m1Range.to);
    expect(yearly.range.group).toBe('month');
    expect(usd(yearly).series.find((row) => row.key === m1).sales).toBe(2600);
    expect(usd(yearly).totals.sales).toBe(2600);

    const weekly = await analytics(m1Range.from, m1Range.to, '&group=week');
    expect(weekly.range.group).toBe('week');
    expect(usd(weekly).series.reduce((total, row) => total + row.sales, 0)).toBe(2600);
  });

  it('supports any custom range', async () => {
    const custom = usd(await analytics(m1Day(6), m1Day(13)));
    expect(custom.totals.sales).toBe(2000);
    expect(custom.totals.purchases).toBe(0);
    expect(custom.purchases.supplierPayments).toBe(400);
    expect(custom.cash.ownerWithdrawals).toBe(70);
    const empty = usd(await analytics(m1Day(21), m1Day(22)));
    expect(empty.totals.sales).toBe(0);
    expect(empty.profit.estimate.margin).toBeNull();
  });

  it('compares with the previous period of the same length', async () => {
    const report = await analytics(m1Range.from, m1Range.to, '&compare=1');
    expect(report.previous.range.to).toBe(addDays(m1Range.from, -1));
    expect(report.previous.byCurrency.USD.sales).toBe(0);
    const next = await analytics(`${monthOf(addDays(m1Range.to, 1))}-01`, addDays(m1Range.to, 1) > today ? today : addDays(m1Range.to, 1), '&compare=1');
    expect(next.previous).not.toBeNull();
    expect(m2 < m1).toBe(true);
  });

  it('rejects invalid ranges', async () => {
    expect((await call('get', '/analytics?from=2026-05-10&to=2026-05-01')).status).toBe(400);
    expect((await call('get', '/analytics?from=2020-01-01&to=2026-05-01')).status).toBe(400);
    expect((await call('get', '/analytics?from=oops&to=2026-05-01')).status).toBe(400);
  });
});

describe('drill-down and dashboard', () => {
  it('lists the transactions behind a report figure', async () => {
    const byCategory = (await call('get', `/operations?ledger=expenses&category=${encodeURIComponent('كهرباء')}&from=${m1Range.from}&to=${m1Range.to}&status=active`)).body;
    expect(byCategory.operations.map((op) => op.type)).toEqual(['electricity_bill']);
    const bySource = (await call('get', `/operations?source=register&from=${m1Range.from}&to=${m1Range.to}`)).body;
    expect(bySource.operations.map((op) => op.type)).toEqual(['purchase']);
    const supplier = (await call('get', `/operations?partyId=${ids.supplier}&sort=amount_desc`)).body;
    expect(supplier.operations.map((op) => op.amount)).toEqual([200, 150]);
    const search = (await call('get', `/operations?q=${encodeURIComponent('كهرباء')}`)).body;
    expect(search.operations).toHaveLength(1);
    const landlord = (await call('get', '/operations?ledger=landlord')).body;
    expect(landlord.operations.map((op) => op.type).sort()).toEqual(['electricity_bill', 'landlord_rent', 'landlord_rent']);
  });

  it('exposes the month summary and sparkline for the dashboard', async () => {
    const overview = (await call('get', '/overview')).body;
    expect(overview.monthSummary.USD).toHaveProperty('profit');
    expect(overview.sparkline.USD).toHaveLength(14);
    expect(overview.landlord.USD).toBeLessThan(0);
  });

  it('lists days with register activity that were never closed', async () => {
    await record('expense', { category: 'نظافة', currency: 'USD', amount: 7, source: 'register', date: today });
    const report = await analytics(today, today);
    expect(report.unclosedDays).toEqual([today]);
  });

  it('includes credit-sale details for a closed day even when its sales effect is zero', async () => {
    const date = m1Day(22);
    await record('landlord_take', { partyId: ids.landlord, currency: 'USD', amount: 25, purpose: 'loan', source: 'treasury', date });
    await record('landlord_settle', { partyId: ids.landlord, currency: 'USD', amount: 25, applyTo: 'loan', destination: 'register', date });
    await record('customer_debt', { partyId: ids.customer, currency: 'USD', amount: 25, date });
    const pending = (await call('get', `/summaries/sales?from=${date}&to=${date}`)).body;
    expect(pending.days).toEqual([]);
    await record('daily_closing', { date, counted: { USD: 0 } });
    const response = await call('get', `/summaries/sales?from=${date}&to=${date}`);
    expect(response.status).toBe(200);
    expect(response.body.report.byCurrency.USD.totals).toMatchObject({ sales: 0, creditSales: 25 });
    expect(response.body.days[0].entries.map((entry) => entry.type).sort()).toEqual(['customer_debt', 'daily_closing']);
  });
});
