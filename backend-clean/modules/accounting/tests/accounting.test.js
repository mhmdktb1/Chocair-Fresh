import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../../../server.js';
import * as accountingModels from '../models/accountingModels.js';
import { addDays, monthOf, monthRange, todayLocal } from '../utils/dates.js';

jest.setTimeout(90000);

const today = todayLocal();
const yesterday = addDays(today, -1);
const setupDate = addDays(today, -3);

let mongoServer;
let token;
let shopperToken;
const ids = {};
const ops = {};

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
const overview = async () => (await call('get', '/overview')).body;
const party = async (name) => (await call('get', '/parties?includeInactive=true')).body.find((p) => p.name === name);
const report = async () => (await call('get', `/reports?from=${yesterday}&to=${today}`)).body;

beforeAll(async () => {
  const cachedBinary = fileURLToPath(new URL('../../../node_modules/.cache/mongodb-memory-server/mongod-x64-win32-6.0.14.exe', import.meta.url));
  if (existsSync(cachedBinary)) process.env.MONGOMS_SYSTEM_BINARY = cachedBinary;
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGO_URI = `${mongoServer.getUri()}store_test`;
  process.env.JWT_SECRET = 'store_auth_secret_used_only_for_test';
  await mongoose.connect(process.env.MONGO_URI);
  const users = mongoose.connection.collection('users');
  const admin = await users.insertOne({ name: 'Store Admin', isAdmin: true });
  const shopper = await users.insertOne({ name: 'Shopper', isAdmin: false });
  token = jwt.sign({ id: admin.insertedId }, process.env.JWT_SECRET);
  shopperToken = jwt.sign({ id: shopper.insertedId }, process.env.JWT_SECRET);
  await mongoose.connection.collection('orders').insertOne({ totalPrice: 42 });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('access and isolation', () => {
  it('requires the existing admin session', async () => {
    await request(app).get('/api/accounting/overview').expect(401);
    await request(app).get('/api/accounting/overview').set('Authorization', `Bearer ${shopperToken}`).expect(401);
  });

  it('seeds the owners and landlord once', async () => {
    const list = (await call('get', '/parties')).body;
    expect(list.filter((p) => p.type === 'owner').map((p) => p.name).sort()).toEqual(['أنس', 'يوسف'].sort());
    expect(list.filter((p) => p.type === 'landlord')).toHaveLength(1);
    ids.anas = list.find((p) => p.name === 'أنس').id;
    ids.yousef = list.find((p) => p.name === 'يوسف').id;
    ids.landlord = list.find((p) => p.type === 'landlord').id;
    await call('get', '/parties');
    expect((await call('get', '/parties?type=owner')).body).toHaveLength(2);
  });
});

describe('daily workflow', () => {
  it('sets up parties and opening balances', async () => {
    const wholesale = await ok(call('post', '/parties', { type: 'wholesale', name: 'سوق الخضار' }));
    const supplier = await ok(call('post', '/parties', { type: 'supplier', name: 'مورد الفواكه' }));
    const customer = await ok(call('post', '/parties', { type: 'customer', name: 'أبو خالد' }));
    const employee = await ok(call('post', '/parties', { type: 'employee', name: 'محمد', monthlySalary: 300, salaryCurrency: 'USD' }));
    Object.assign(ids, { wholesale: wholesale.id, supplier: supplier.id, customer: customer.id, employee: employee.id });
    await rejected(call('post', '/parties', { type: 'customer', name: 'أبو خالد' }), 409);

    await ok(record('opening_balance', { kind: 'treasury', currency: 'USD', amount: 1000, date: setupDate }));
    await ok(record('opening_balance', { kind: 'treasury', currency: 'LBP', amount: 5000000, date: setupDate }));
    await ok(record('register_float', { target: { USD: 100 }, adjustTreasury: false, date: setupDate }));
    const state = await overview();
    expect(state.treasury).toEqual({ USD: 1000, LBP: 5000000 });
    expect(state.float.USD).toBe(100);
  });

  it('records purchases on credit and partly paid from the register', async () => {
    const credit = await ok(record('purchase', { partyId: ids.wholesale, currency: 'USD', total: 500, paidNow: 0 }));
    ops.wholesalePurchase = credit.operation.id;
    expect(credit.operation.impact.join(' ')).toContain('دين سوق الخضار');
    const partial = await ok(record('purchase', { partyId: ids.supplier, currency: 'USD', total: 200, paidNow: 80, source: 'register' }));
    ops.supplierPurchase = partial.operation.id;

    expect((await party('سوق الخضار')).balance.USD).toBe(500);
    expect((await party('مورد الفواكه')).balance.USD).toBe(120);
    const state = await overview();
    expect(state.treasury.USD).toBe(1000);
    expect(state.register.payouts.USD).toBe(80);
  });

  it('records a customer debt and a treasury expense', async () => {
    await ok(record('customer_debt', { partyId: ids.customer, currency: 'USD', amount: 50 }));
    const expense = await ok(record('expense', { category: 'كهرباء', currency: 'USD', amount: 20, source: 'treasury' }));
    ops.expense = expense.operation.id;
    const state = await overview();
    expect(state.register.newDebts.USD).toBe(50);
    expect(state.treasury.USD).toBe(980);
    expect((await party('أبو خالد')).balance.USD).toBe(50);
  });

  it('closes the day: sales = collection + register payouts + new debts, deposit goes to the treasury', async () => {
    const preview = await ok(call('post', '/operations/preview', { type: 'daily_closing', data: { counted: { USD: 400 } } }), 200);
    expect(preview.ok).toBe(true);
    expect(preview.operation.payload.closing.USD).toMatchObject({ counted: 400, float: 100, collection: 300, payouts: 80, newDebts: 50, sales: 430 });

    const closing = await ok(record('daily_closing', { counted: { USD: 400 } }));
    ops.closing = closing.operation.id;
    const state = await overview();
    expect(state.treasury.USD).toBe(1280);
    expect(state.register.closing.payload.closing.USD.sales).toBe(430);
    expect((await report()).sales.USD).toBe(430);
    await rejected(record('daily_closing', { counted: { USD: 400 } }), 409, 'مسبقاً');
  });

  it('does not count a debt collection as sales and does not count a settlement as a purchase', async () => {
    await ok(record('customer_payment', { partyId: ids.customer, currency: 'USD', amount: 50 }));
    expect((await party('أبو خالد')).balance.USD).toBe(0);
    await ok(record('supplier_payment', { partyId: ids.wholesale, currency: 'USD', amount: 500, source: 'treasury' }));
    const state = await overview();
    expect(state.treasury.USD).toBe(1280 + 50 - 500);
    const figures = await report();
    expect(figures.sales.USD).toBe(430);
    expect(figures.purchases.USD).toBe(700);
    expect((await party('سوق الخضار')).balance.USD).toBe(0);
  });

  it('rejects overpayments and operations with the wrong currency', async () => {
    await rejected(record('supplier_payment', { partyId: ids.supplier, currency: 'USD', amount: 200, source: 'treasury' }), 400, 'أكبر من المتبقي');
    await rejected(record('supplier_payment', { partyId: ids.supplier, currency: 'LBP', amount: 1000, source: 'treasury' }), 400, 'لا يوجد رصيد');
    await rejected(record('customer_payment', { partyId: ids.customer, currency: 'USD', amount: 1 }), 400);
    await rejected(record('expense', { category: 'x', currency: 'USD', amount: 5 }), 400, 'مصدر');
    await rejected(record('expense', { category: 'x', currency: 'USD', amount: -5, source: 'treasury' }), 400);
  });

  it('freezes a closed day for register-related entries', async () => {
    await rejected(record('expense', { category: 'نقل', currency: 'USD', amount: 10, source: 'register' }), 409, 'مقفل');
    await rejected(record('customer_debt', { partyId: ids.customer, currency: 'USD', amount: 10 }), 409, 'مقفل');
    await rejected(call('put', `/operations/${ops.supplierPurchase}`, { data: { partyId: ids.supplier, currency: 'USD', total: 150, paidNow: 80, source: 'register' } }), 409, 'مقفل');
    await rejected(call('post', `/operations/${ops.supplierPurchase}/void`, { reason: 'خطأ' }), 409, 'مقفل');
    await ok(record('expense', { category: 'نقل', currency: 'USD', amount: 10, source: 'treasury' }));
  });

  it('tracks owner withdrawals individually from the chosen source', async () => {
    await ok(record('owner_withdrawal', { partyId: ids.anas, currency: 'USD', amount: 50, source: 'register', date: yesterday }));
    await ok(record('owner_withdrawal', { partyId: ids.yousef, currency: 'USD', amount: 30, source: 'treasury' }));
    const anas = await party('أنس');
    const yousef = await party('يوسف');
    expect(anas.balance.USD).toBe(50);
    expect(yousef.balance.USD).toBe(30);
    const figures = await report();
    expect(figures.withdrawalsByOwner.find((row) => row.label === 'أنس').total).toBe(50);
    const state = await overview();
    expect(state.pendingDays).toContain(yesterday);
  });

  it('pays employees and tracks the remaining salary', async () => {
    await ok(record('employee_payment', { partyId: ids.employee, amount: 100, source: 'treasury' }));
    const employee = await party('محمد');
    expect(employee.salary).toMatchObject({ monthlySalary: 300, accrued: 300, paid: 100, remaining: 200, remainingThisMonth: 200 });
    await ok(record('employee_payment', { partyId: ids.employee, amount: 200, source: 'treasury' }));
    expect((await party('محمد')).salary.remaining).toBe(0);
    const statement = (await call('get', `/parties/${ids.employee}/statement`)).body;
    expect(statement.lines.map((line) => line.amount).sort((a, b) => a - b)).toEqual([-200, -100, 300]);
  });

  it('tracks the landlord in both directions', async () => {
    await ok(record('landlord_take', { partyId: ids.landlord, currency: 'USD', amount: 100, source: 'treasury' }));
    await ok(record('landlord_settle', { partyId: ids.landlord, currency: 'USD', amount: 60 }));
    expect((await party('المؤجّر')).balance.USD).toBe(40);
    await rejected(record('landlord_settle', { partyId: ids.landlord, currency: 'USD', amount: 60 }), 400, 'أكبر من المتبقي');
  });

  it('keeps USD and LBP balances separate', async () => {
    await ok(record('purchase', { partyId: ids.wholesale, currency: 'LBP', total: 2000000, paidNow: 500000, source: 'treasury' }));
    const wholesale = await party('سوق الخضار');
    expect(wholesale.balance).toEqual({ USD: 0, LBP: 1500000 });
    expect((await overview()).treasury.LBP).toBe(5000000 - 500000);
  });
});

describe('corrections never corrupt the books', () => {
  it('edits an operation in place and keeps its history', async () => {
    const before = (await overview()).treasury.USD;
    const edited = await ok(call('put', `/operations/${ops.expense}`, { data: { category: 'كهرباء', currency: 'USD', amount: 25, source: 'treasury' } }), 200);
    expect(edited.operation.revisionCount).toBe(1);
    expect((await overview()).treasury.USD).toBe(before - 5);
    const detail = (await call('get', `/operations/${ops.expense}`)).body;
    expect(detail.revisions[0].payload.amount).toBe(20);
  });

  it('refuses edits and cancellations that would make a debt negative', async () => {
    await rejected(call('put', `/operations/${ops.wholesalePurchase}`, { data: { partyId: ids.wholesale, currency: 'USD', total: 450, paidNow: 0 } }), 409, 'سالباً');
    await rejected(call('post', `/operations/${ops.wholesalePurchase}/void`, { reason: 'خطأ' }), 409, 'سالباً');
  });

  it('cancelling the closing reopens the day, then the day can be corrected and closed again', async () => {
    const before = (await overview()).treasury.USD;
    await ok(call('post', `/operations/${ops.closing}/void`, { reason: 'تصحيح' }), 200);
    expect((await overview()).treasury.USD).toBe(before - 300);
    expect((await report()).sales.USD).toBe(0);

    await ok(call('put', `/operations/${ops.supplierPurchase}`, { data: { partyId: ids.supplier, currency: 'USD', total: 150, paidNow: 80, source: 'register' } }), 200);
    expect((await party('مورد الفواكه')).balance.USD).toBe(70);

    await ok(record('daily_closing', { counted: { USD: 400 } }));
    expect((await report()).sales.USD).toBe(430);
    expect((await overview()).treasury.USD).toBe(before);
  });

  it('rejects a closing whose computed sales would be negative', async () => {
    await rejected(record('daily_closing', { date: yesterday, counted: { USD: 0 } }), 400, 'سالبة');
    const closing = await ok(record('daily_closing', { date: yesterday, counted: { USD: 160 } }));
    expect(closing.operation.payload.closing.USD).toMatchObject({ collection: 60, payouts: 50, sales: 110 });
    await rejected(record('owner_withdrawal', { partyId: ids.anas, currency: 'USD', amount: 5, source: 'register', date: yesterday }), 409, 'مقفل');
  });

  it('is idempotent for a repeated submission', async () => {
    const clientId = randomUUID();
    const data = { category: 'أكياس', currency: 'USD', amount: 7, source: 'treasury' };
    const first = await ok(call('post', '/operations', { type: 'expense', data, clientId }));
    const second = await ok(call('post', '/operations', { type: 'expense', data, clientId }), 200);
    expect(second.operation.id).toBe(first.operation.id);
    const list = (await call('get', '/operations?type=expense&status=active')).body;
    expect(list.operations.filter((op) => op.payload.category === 'أكياس')).toHaveLength(1);
  });
});

describe('periodic stocktake and reports', () => {
  it('reconciles the treasury count and snapshots the capital', async () => {
    const state = await overview();
    const book = state.treasury.USD;
    const result = await ok(record('stocktake', { inventory: { USD: 3000 }, countedTreasury: { USD: book - 10 } }));
    const snapshot = result.operation.payload.snapshot.USD;
    expect(snapshot.treasury).toBe(book - 10);
    expect(snapshot.inventory).toBe(3000);
    expect((await overview()).treasury.USD).toBe(book - 10);
    const capital = (await call('get', '/capital')).body;
    expect(capital.book.USD.capital).toBeCloseTo(
      capital.book.USD.treasury + capital.book.USD.receivables + capital.book.USD.landlord + 3000 - capital.book.USD.payables,
    );
    expect(capital.history).toHaveLength(1);
  });

  it('keeps a consistent treasury ledger', async () => {
    const ledger = (await call('get', '/treasury')).body;
    const state = await overview();
    expect(ledger.balance).toEqual(state.treasury);
    ['USD', 'LBP'].forEach((currency) => {
      const lines = ledger.lines.filter((line) => line.currency === currency);
      expect(lines[0].balance).toBe(state.treasury[currency]);
    });
  });

  it('never touches e-commerce data and only uses accounting_ collections', async () => {
    expect(await mongoose.connection.collection('orders').countDocuments()).toBe(1);
    const models = Object.values(accountingModels).filter((value) => value?.collection);
    expect(models.every((m) => m.collection.name.startsWith('accounting_'))).toBe(true);
  });

  describe('accounting reset', () => {
    const nextMonth = monthOf(addDays(monthRange(monthOf(today)).to, 1));

    it('requires an administrator and explicit confirmation without deleting records', async () => {
      const before = await accountingModels.AccountingOperation.countDocuments();
      await request(app).post('/api/accounting/reset').send({ confirmation: 'حذف الحسابات' }).expect(401);
      await request(app).post('/api/accounting/reset').set('Authorization', `Bearer ${shopperToken}`).send({ confirmation: 'حذف الحسابات' }).expect(401);
      await rejected(call('post', '/reset', { confirmation: 'wrong' }), 400);
      expect(await accountingModels.AccountingOperation.countDocuments()).toBe(before);
    });

    it('clears accounting data, restores defaults, and preserves settings and store data', async () => {
      await ok(call('put', '/landlord/settings', { rentAmount: 300, rentFrom: monthOf(today), electricityShopPct: 65 }), 200);
      await ok(call('patch', `/parties/${ids.yousef}`, { name: 'اسم تجريبي' }), 200);
      const auditCount = await accountingModels.AccountingAuditLog.countDocuments();
      const result = await ok(call('post', '/reset', { confirmation: 'حذف الحسابات' }), 200);
      expect(result.nextRentMonth).toBe(nextMonth);
      expect(await accountingModels.AccountingOperation.countDocuments()).toBe(0);
      const parties = (await call('get', '/parties?includeInactive=true')).body;
      expect(parties.map((item) => item.name).sort()).toEqual(['أنس', 'يوسف', 'المؤجّر'].sort());
      const state = await overview();
      expect(state.treasury).toEqual({ USD: 0, LBP: 0 });
      expect(state.float).toEqual({ USD: 0, LBP: 0 });
      expect(state.customers.total).toEqual({ USD: 0, LBP: 0 });
      expect(state.landlord).toEqual({ USD: 0, LBP: 0 });
      const landlord = (await call('get', '/landlord')).body;
      expect(landlord.settings).toMatchObject({ rentAmount: 300, electricityShopPct: 65, accrueFrom: nextMonth });
      expect(await accountingModels.AccountingOperation.countDocuments()).toBe(0);
      expect(await accountingModels.AccountingAuditLog.countDocuments()).toBeGreaterThan(auditCount);
      expect(await mongoose.connection.collection('orders').countDocuments()).toBe(1);
      expect(await mongoose.connection.collection('users').countDocuments()).toBe(2);
    });

    it('resumes automatic rent once next month arrives', async () => {
      jest.useFakeTimers({
        doNotFake: ['hrtime', 'nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'queueMicrotask'],
      });
      try {
        jest.setSystemTime(new Date(`${nextMonth}-01T12:00:00Z`));
        const landlord = (await call('get', '/landlord')).body;
        expect(landlord.balance.USD.rent).toBe(-300);
        await call('get', '/landlord');
        expect(await accountingModels.AccountingOperation.countDocuments({ type: 'landlord_rent' })).toBe(1);
      } finally {
        jest.useRealTimers();
      }
    });
  });

});
