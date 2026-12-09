import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../../../server.js';
import accountingConnection, { connectAccountingDB } from '../config/accountingDb.js';
import { AccountingAccount, AccountingTransaction } from '../models/accountingModels.js';
import * as accountingModels from '../models/accountingModels.js';
import { logAccountingJwtDiagnostics } from '../services/accountingService.js';

jest.setTimeout(60000);

let mongoServer;
let storeToken;
let storeAdminId;

beforeAll(async () => {
  const cachedBinary = fileURLToPath(new URL('../../../node_modules/.cache/mongodb-memory-server/mongod-x64-win32-6.0.14.exe', import.meta.url));
  if (existsSync(cachedBinary)) process.env.MONGOMS_SYSTEM_BINARY = cachedBinary;
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  process.env.MONGO_URI = `${uri}store_test`;
  delete process.env.ACCOUNTING_MONGO_URI;
  process.env.JWT_SECRET = 'store_auth_secret_used_only_for_test';
  process.env.ACCOUNTING_JWT_SECRET = 'separate_accounting_auth_secret_for_test';
  await mongoose.connect(process.env.MONGO_URI);
  const storeUser = await mongoose.connection.collection('users').insertOne({
    name: 'Store Admin',
    isAdmin: true,
  });
  storeAdminId = storeUser.insertedId;
  storeToken = jwt.sign({ id: storeUser.insertedId }, process.env.JWT_SECRET);
  await connectAccountingDB();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Independent accounting API', () => {
  it('logs accounting JWT status without exposing the secret value', () => {
    const log = jest.spyOn(console, 'info').mockImplementation(() => {});
    try {
      logAccountingJwtDiagnostics('test');
      expect(log).toHaveBeenCalledWith('[accounting-jwt:test]', expect.objectContaining({
        configured: true,
        length: process.env.ACCOUNTING_JWT_SECRET.length,
        environment: 'test',
      }));
      expect(JSON.stringify(log.mock.calls)).not.toContain(process.env.ACCOUNTING_JWT_SECRET);
    } finally {
      log.mockRestore();
    }
  });

  it('requires accounting authentication and rejects an e-commerce admin token', async () => {
    expect(await request(app).get('/api/accounting/dashboard').expect(401)).toBeDefined();
    await request(app)
      .get('/api/accounting/dashboard')
      .set('Authorization', `Bearer ${storeToken}`)
      .expect(401);
  });

  it('uses the existing MongoDB connection and namespaces every accounting collection', async () => {
    expect(await connectAccountingDB()).toBe(mongoose.connection);
    expect(accountingConnection).toBe(mongoose.connection);
    expect(AccountingAccount.collection.name).toBe('accounting_accounts');
    expect(AccountingTransaction.collection.name).toBe('accounting_transactions');
    expect(Object.values(accountingModels).every(({ collection }) => collection.name.startsWith('accounting_'))).toBe(true);
  });

  it('exchanges a store admin session for an accounting-only session', async () => {
    const exchange = () => request(app)
      .post('/api/accounting/auth/admin-session')
      .set('Authorization', `Bearer ${storeToken}`)
      .expect(200);
    const [login, secondLogin] = await Promise.all([exchange(), exchange()]);
    expect(login.body.user.role).toBe('accounting_admin');
    expect(login.body.user.storeAdminId).toBe(String(storeAdminId));
    expect(login.body.token).not.toBe(storeToken);
    expect(secondLogin.body.user.id).toBe(login.body.user.id);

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
    expect(accountingConnection.name).toBe('store_test');
    expect(mongoose.connection.name).toBe('store_test');
    expect(accountingConnection.collection('accounting_transactions').name).toBe('accounting_transactions');
    expect(await accountingConnection.db.listCollections({ name: 'accounting_accounts' }).hasNext()).toBe(true);
    expect(await mongoose.connection.db.listCollections({ name: 'accounting_transactions' }).hasNext()).toBe(true);
  });

  it('does not allow a non-admin store user to exchange a session', async () => {
    const storeUser = await mongoose.connection.collection('users').insertOne({ name: 'Shopper', isAdmin: false });
    const token = jwt.sign({ id: storeUser.insertedId }, process.env.JWT_SECRET);
    await request(app)
      .post('/api/accounting/auth/admin-session')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });
});
