import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../../../server.js';
import accountingConnection, { connectAccountingDB } from '../config/accountingDb.js';
import { AccountingTransaction } from '../models/accountingModels.js';

jest.setTimeout(60000);

let mongoServer;
let storeToken;

beforeAll(async () => {
  const cachedBinary = fileURLToPath(new URL('../../../node_modules/.cache/mongodb-memory-server/mongod-x64-win32-6.0.14.exe', import.meta.url));
  if (existsSync(cachedBinary)) process.env.MONGOMS_SYSTEM_BINARY = cachedBinary;
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  process.env.MONGO_URI = `${uri}store_test`;
  process.env.ACCOUNTING_MONGO_URI = `${uri}accounting_test`;
  process.env.JWT_SECRET = 'store_auth_secret_used_only_for_test';
  process.env.ACCOUNTING_JWT_SECRET = 'separate_accounting_auth_secret_for_test';
  process.env.ACCOUNTING_USER_1_USERNAME = 'accounting-one';
  process.env.ACCOUNTING_USER_1_PASSWORD = 'accounting-password-one';
  process.env.ACCOUNTING_USER_1_NAME = 'Accounting One';
  process.env.ACCOUNTING_USER_2_USERNAME = 'accounting-two';
  process.env.ACCOUNTING_USER_2_PASSWORD = 'accounting-password-two';
  process.env.ACCOUNTING_USER_2_NAME = 'Accounting Two';
  process.env.ACCOUNTING_USER_3_USERNAME = 'accounting-three';
  process.env.ACCOUNTING_USER_3_PASSWORD = 'accounting-password-three';
  process.env.ACCOUNTING_USER_3_NAME = 'Accounting Three';
  await mongoose.connect(process.env.MONGO_URI);
  const storeUser = await mongoose.connection.collection('users').insertOne({
    name: 'Store Admin',
    isAdmin: true,
  });
  storeToken = jwt.sign({ id: storeUser.insertedId }, process.env.JWT_SECRET);
  await connectAccountingDB();
});

afterAll(async () => {
  if (accountingConnection.readyState === 1) await accountingConnection.close();
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Independent accounting API', () => {
  it('refuses to point accounting at the store database', async () => {
    const accountingUri = process.env.ACCOUNTING_MONGO_URI;
    process.env.ACCOUNTING_MONGO_URI = process.env.MONGO_URI;
    await expect(connectAccountingDB()).rejects.toMatchObject({ status: 503 });
    process.env.ACCOUNTING_MONGO_URI = accountingUri;
  });

  it('requires accounting authentication and rejects an e-commerce admin token', async () => {
    expect(await request(app).get('/api/accounting/dashboard').expect(401)).toBeDefined();
    await request(app)
      .get('/api/accounting/dashboard')
      .set('Authorization', `Bearer ${storeToken}`)
      .expect(401);
  });

  it('logs in an independently configured user and writes only to accounting collections', async () => {
    const login = await request(app)
      .post('/api/accounting/auth/login')
      .send({ username: 'accounting-one', password: 'accounting-password-one' })
      .expect(200);
    expect(login.body.user.role).toBe('accounting_admin');

    await mongoose.connection.collection('orders').insertOne({ totalPrice: 42 });
    const transaction = await request(app)
      .post('/api/accounting/transactions')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({
        type: 'income',
        category: 'manual-entry',
        description: 'Cash received',
        amount: 125,
        account: 'cash',
      })
      .expect(201);

    expect(transaction.body.amount).toBe(125);
    expect(await AccountingTransaction.countDocuments()).toBe(1);
    expect(await mongoose.connection.collection('orders').countDocuments()).toBe(1);
    expect(accountingConnection.name).toBe('accounting_test');
    expect(mongoose.connection.name).toBe('store_test');
    expect(accountingConnection.collection('accounting_transactions').name).toBe('accounting_transactions');
    expect(await mongoose.connection.db.listCollections({ name: 'accounting_transactions' }).hasNext()).toBe(false);
    expect(await accountingConnection.db.listCollections({ name: 'accounting_accounts' }).hasNext()).toBe(true);
    expect(await mongoose.connection.db.listCollections({ name: 'accounting_accounts' }).hasNext()).toBe(false);
  });
});
