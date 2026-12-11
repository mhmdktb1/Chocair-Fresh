import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../../../server.js';
import { AccountingOperation, AccountingSetting } from '../models/accountingModels.js';
import { addDays, monthOf, todayLocal } from '../utils/dates.js';

jest.setTimeout(90000);

const today = todayLocal();
const thisMonth = monthOf(today);
const monthBefore = (month, count = 1) => {
  let cursor = `${month}-01`;
  for (let i = 0; i < count; i += 1) cursor = addDays(cursor, -1).slice(0, 8) + '01';
  return monthOf(cursor);
};

let mongoServer;
let token;
let landlordId;

const call = (method, path, body) => {
  const req = request(app)[method](`/api/accounting${path}`).set('Authorization', `Bearer ${token}`);
  return body === undefined ? req : req.send(body);
};
const record = (type, data) => call('post', '/operations', { type, data, clientId: randomUUID() });
const ok = async (promise, status = 201) => {
  const res = await promise;
  expect(res.status).toBe(status);
  return res.body;
};
const rejected = async (promise, status, text) => {
  const res = await promise;
  expect(res.status).toBe(status);
  if (text) expect(res.body.message).toContain(text);
  return res.body;
};
const account = async () => (await call('get', '/landlord')).body;
const overview = async () => (await call('get', '/overview')).body;
const analytics = async (from, to, extra = '') => (await call('get', `/analytics?from=${from}&to=${to}${extra}`)).body;
const resetBooks = async () => {
  await AccountingOperation.deleteMany({});
  await AccountingSetting.deleteMany({});
};
const settings = (body) => call('put', '/landlord/settings', body);

beforeAll(async () => {
  const cachedBinary = fileURLToPath(new URL('../../../node_modules/.cache/mongodb-memory-server/mongod-x64-win32-6.0.14.exe', import.meta.url));
  if (existsSync(cachedBinary)) process.env.MONGOMS_SYSTEM_BINARY = cachedBinary;
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGO_URI = `${mongoServer.getUri()}landlord_test`;
  process.env.JWT_SECRET = 'store_auth_secret_used_only_for_test';
  await mongoose.connect(process.env.MONGO_URI);
  const admin = await mongoose.connection.collection('users').insertOne({ name: 'Store Admin', isAdmin: true });
  token = jwt.sign({ id: admin.insertedId }, process.env.JWT_SECRET);
  landlordId = (await call('get', '/parties?type=landlord')).body[0].id;
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('monthly rent accrual', () => {
  it('accrues automatically without payment and never twice', async () => {
    await resetBooks();
    const saved = await ok(settings({ rentAmount: 2000, rentFrom: thisMonth, currency: 'USD', electricityShopPct: 60 }), 200);
    expect(saved.settings.rentAmount).toBe(2000);
    await Promise.all(Array.from({ length: 6 }, () => call('get', '/landlord')));
    await settings({ rentAmount: 2000, rentFrom: thisMonth });
    await overview();
    expect(await AccountingOperation.countDocuments({ type: 'landlord_rent' })).toBe(1);

    const state = await account();
    expect(state.balance.USD).toMatchObject({ rent: -2000, loan: 0, electricity: 0, net: -2000, weOwe: 2000, owesUs: 0 });
    expect(state.totals.USD.rentAccrued).toBe(2000);
    const report = await analytics(`${thisMonth}-01`, today);
    expect(report.byCurrency.USD.expenses.byCategory.find((row) => row.label === 'إيجار').total).toBe(2000);
    expect((await overview()).treasury.USD).toBe(0);
  });

  it('accrues missed months once, and a cancelled month is not recreated', async () => {
    await resetBooks();
    await ok(settings({ rentAmount: 2000, rentFrom: thisMonth }), 200);
    await ok(settings({ rentAmount: 1800, rentFrom: monthBefore(thisMonth, 2) }), 200);
    const rents = await AccountingOperation.find({ type: 'landlord_rent' }).sort({ date: 1 }).lean();
    expect(rents.map((op) => [op.payload.month, op.payload.amount])).toEqual([
      [monthBefore(thisMonth, 2), 1800],
      [monthBefore(thisMonth, 1), 1800],
      [thisMonth, 2000],
    ]);
    expect((await account()).balance.USD.net).toBe(-5600);

    await ok(call('post', `/operations/${rents[1]._id}/void`, { reason: 'تجربة' }), 200);
    await ok(settings({ rentAmount: 2000, rentFrom: thisMonth }), 200);
    expect(await AccountingOperation.countDocuments({ type: 'landlord_rent' })).toBe(3);
    expect((await account()).balance.USD.net).toBe(-3800);
  });
});

describe('landlord two-way account', () => {
  const ids = {};

  it('advance toward rent is not an expense; a loan stays separate from rent', async () => {
    await resetBooks();
    await ok(record('opening_balance', { kind: 'treasury', currency: 'USD', amount: 10000, date: addDays(today, -3) }));
    await ok(settings({ rentAmount: 2000, rentFrom: thisMonth, electricityShopPct: 60 }), 200);

    await ok(record('landlord_take', { partyId: landlordId, currency: 'USD', amount: 500, source: 'treasury', purpose: 'rent' }));
    let state = await account();
    expect(state.balance.USD).toMatchObject({ rent: -1500, loan: 0, net: -1500 });
    expect((await overview()).treasury.USD).toBe(9500);
    const month = await analytics(`${thisMonth}-01`, today);
    expect(month.byCurrency.USD.expenses.operating).toBe(2000);

    const loan = await ok(record('landlord_take', { partyId: landlordId, currency: 'USD', amount: 2000, source: 'treasury', purpose: 'loan' }));
    ids.loan = loan.operation.id;
    state = await account();
    expect(state.balance.USD).toMatchObject({ rent: -1500, loan: 2000, net: 500, owesUs: 500, weOwe: 0 });
    expect((await overview()).treasury.USD).toBe(7500);
    expect((await analytics(`${thisMonth}-01`, today)).byCurrency.USD.expenses.operating).toBe(2000);
  });

  it('records electricity as one operation: full cash out, 60% expense, 40% receivable', async () => {
    const before = (await overview()).treasury.USD;
    const bill = await ok(record('electricity_bill', { partyId: landlordId, month: thisMonth, currency: 'USD', total: 100, source: 'treasury' }));
    expect(bill.operation.payload).toMatchObject({ shopShare: 60, landlordShare: 40, pct: 60 });
    expect((await overview()).treasury.USD).toBe(before - 100);
    const state = await account();
    expect(state.balance.USD.electricity).toBe(40);
    expect(state.balance.USD.net).toBe(540);
    expect(state.totals.USD.electricityShare).toBe(40);
    const month = await analytics(`${thisMonth}-01`, today);
    expect(month.byCurrency.USD.expenses.byCategory.find((row) => row.label === 'كهرباء').total).toBe(60);
    expect(month.byCurrency.USD.expenses.operating).toBe(2060);
    await rejected(record('electricity_bill', { partyId: landlordId, month: thisMonth, currency: 'USD', total: 80, source: 'treasury' }), 409, 'مسجلة مسبقاً');
  });

  it('repayments settle one component, with explicit cash destination', async () => {
    const treasury = (await overview()).treasury.USD;
    await ok(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 200, applyTo: 'loan', destination: 'treasury' }));
    expect((await overview()).treasury.USD).toBe(treasury + 200);
    expect((await account()).balance.USD).toMatchObject({ loan: 1800, net: 340 });

    await rejected(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 41, applyTo: 'electricity', destination: 'treasury' }), 400, 'أكبر من المتبقي');
    await rejected(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 5000, applyTo: 'loan', destination: 'treasury' }), 400, 'أكبر من المتبقي');

    const external = await ok(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 40, applyTo: 'electricity', destination: 'external' }));
    expect(external.operation.effects.map((e) => e.ledger)).toEqual(['landlord']);
    expect((await overview()).treasury.USD).toBe(treasury + 200);
    expect((await account()).balance.USD).toMatchObject({ electricity: 0, net: 300 });
  });

  it('net-off moves what he owes against the rent we owe, with no cash', async () => {
    const treasury = (await overview()).treasury.USD;
    const offset = await ok(record('landlord_offset', { partyId: landlordId, currency: 'USD', amount: 300, component: 'loan' }));
    expect(offset.operation.effects.every((e) => e.ledger === 'landlord')).toBe(true);
    expect((await overview()).treasury.USD).toBe(treasury);
    expect((await account()).balance.USD).toMatchObject({ rent: -1200, loan: 1500, net: 300 });
    await rejected(record('landlord_offset', { partyId: landlordId, currency: 'USD', amount: 1300, component: 'loan' }), 400, 'أكبر من الإيجار المستحق');
  });

  it('the account becomes negative when we owe more, and the statement matches the balance', async () => {
    await ok(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 1500, applyTo: 'loan', destination: 'treasury' }));
    const state = await account();
    expect(state.balance.USD).toMatchObject({ rent: -1200, loan: 0, net: -1200, weOwe: 1200, owesUs: 0 });
    expect(state.lines[0].balance).toBe(state.balance.USD.net);
    const sum = state.lines.reduce((total, line) => total + line.amount, 0);
    expect(sum).toBe(state.balance.USD.net);
    expect((await overview()).landlord.USD).toBe(-1200);
  });

  it('cannot cancel a loan that was already repaid, and rent can be corrected in place', async () => {
    await rejected(call('post', `/operations/${ids.loan}/void`, { reason: 'خطأ' }), 409, 'سالباً');
    const rent = await AccountingOperation.findOne({ type: 'landlord_rent' });
    const edited = await ok(call('put', `/operations/${rent._id}`, { data: { amount: 2500 } }), 200);
    expect(edited.operation.revisionCount).toBe(1);
    expect(await AccountingOperation.countDocuments({ type: 'landlord_rent' })).toBe(1);
    expect((await account()).balance.USD.rent).toBe(-1700);
    await ok(settings({ rentAmount: 3000, rentFrom: thisMonth }), 200);
    expect((await AccountingOperation.findOne({ type: 'landlord_rent' })).payload.amount).toBe(2500);
  });
});

describe('register funded landlord movements and the daily closing', () => {
  const day = addDays(today, -5);

  it('money he takes from the register follows the sales rule, money returned into it is not a sale', async () => {
    await resetBooks();
    await ok(record('opening_balance', { kind: 'treasury', currency: 'USD', amount: 1000, date: addDays(today, -6) }));
    await ok(record('landlord_take', { partyId: landlordId, currency: 'USD', amount: 350, source: 'register', purpose: 'loan', date: day }));
    await ok(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 100, applyTo: 'loan', destination: 'register', date: day }));
    expect((await account()).balance.USD.loan).toBe(250);

    const closing = await ok(record('daily_closing', { date: day, counted: { USD: 100 } }));
    expect(closing.operation.payload.closing.USD).toMatchObject({ collection: 100, payouts: 350, receipts: 100, sales: 350 });
    expect((await overview()).treasury.USD).toBe(1100);

    await ok(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 200, applyTo: 'loan', destination: 'treasury', date: addDays(day, 3) }));
    const state = await account();
    expect(state.balance.USD).toMatchObject({ loan: 50, net: 50, owesUs: 50 });
    expect((await overview()).treasury.USD).toBe(1300);
    const report = await analytics(day, today);
    expect(report.byCurrency.USD.totals.sales).toBe(350);
  });

  it('closing before recording his payment into the register needs the closing reopened, with no double cash', async () => {
    await resetBooks();
    await ok(record('opening_balance', { kind: 'treasury', currency: 'USD', amount: 1000, date: addDays(today, -6) }));
    await ok(record('landlord_take', { partyId: landlordId, currency: 'USD', amount: 350, source: 'register', purpose: 'loan', date: day }));
    const early = await ok(record('daily_closing', { date: day, counted: { USD: 100 } }));
    expect(early.operation.payload.closing.USD.sales).toBe(450);

    await rejected(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 100, applyTo: 'loan', destination: 'register', date: day }), 409, 'مقفل');
    await ok(call('post', `/operations/${early.operation.id}/void`, { reason: 'تصحيح' }), 200);
    await ok(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 100, applyTo: 'loan', destination: 'register', date: day }));
    const fixed = await ok(record('daily_closing', { date: day, counted: { USD: 100 } }));
    expect(fixed.operation.payload.closing.USD).toMatchObject({ receipts: 100, sales: 350 });
    expect((await overview()).treasury.USD).toBe(1100);
    expect((await account()).balance.USD.loan).toBe(250);
  });

  it('electricity paid from the register is a register payout, and impossible receipts are rejected at closing', async () => {
    await resetBooks();
    await ok(settings({ electricityShopPct: 60 }), 200);
    await ok(record('electricity_bill', { partyId: landlordId, month: thisMonth, currency: 'USD', total: 100, source: 'register', date: day }));
    const closing = await ok(record('daily_closing', { date: day, counted: { USD: 200 } }));
    expect(closing.operation.payload.closing.USD).toMatchObject({ payouts: 100, sales: 300 });
    expect((await overview()).treasury.USD).toBe(200);

    await ok(record('landlord_take', { partyId: landlordId, currency: 'USD', amount: 40, source: 'treasury', purpose: 'loan', date: addDays(day, 1) }));
    await ok(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 30, applyTo: 'loan', destination: 'register', date: addDays(day, 1) }));
    await rejected(record('daily_closing', { date: addDays(day, 1), counted: { USD: 0 } }), 400, 'سالبة');
  });
});

describe('opening balance in both directions', () => {
  it('supports an amount we owe the landlord and an amount he owes us', async () => {
    await resetBooks();
    await ok(record('opening_balance', { kind: 'party', partyId: landlordId, currency: 'USD', amount: 700, direction: 'we_owe', date: addDays(today, -2) }));
    expect((await account()).balance.USD.net).toBe(-700);
    await ok(record('opening_balance', { kind: 'party', partyId: landlordId, currency: 'LBP', amount: 900000, date: addDays(today, -2) }));
    const state = await account();
    expect(state.balance.LBP.net).toBe(900000);
    expect(state.balance.USD.net).toBe(-700);
  });
});

describe('legacy landlord data stays compatible', () => {
  it('treats old uncategorised movements as loans and still validates repayments', async () => {
    await resetBooks();
    const when = addDays(today, -2);
    await AccountingOperation.create({
      type: 'landlord_take',
      date: when,
      summary: 'أخذ المؤجّر مبلغاً',
      party: landlordId,
      partyName: 'المؤجّر',
      currency: 'USD',
      amount: 100,
      payload: { currency: 'USD', amount: 100, source: 'treasury' },
      effects: [
        { ledger: 'landlord', opType: 'landlord_take', party: landlordId, currency: 'USD', amount: 10000, date: when, category: '' },
        { ledger: 'treasury', opType: 'landlord_take', party: landlordId, currency: 'USD', amount: -10000, date: when, category: '' },
      ],
    });
    expect((await account()).balance.USD).toMatchObject({ loan: 100, net: 100 });
    await ok(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 60 }));
    await rejected(record('landlord_settle', { partyId: landlordId, currency: 'USD', amount: 60 }), 400, 'أكبر من المتبقي');
    expect((await account()).balance.USD.net).toBe(40);
  });
});
