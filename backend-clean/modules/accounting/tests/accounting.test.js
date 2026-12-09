import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../../../server.js';
import * as accountingModels from '../models/accountingModels.js';

jest.setTimeout(60000);

const { AccountingTransaction, AccountingAuditLog } = accountingModels;

let mongoServer;
let adminToken;
let adminId;

beforeAll(async () => {
  const cachedBinary = fileURLToPath(new URL('../../../node_modules/.cache/mongodb-memory-server/mongod-x64-win32-6.0.14.exe', import.meta.url));
  if (existsSync(cachedBinary)) process.env.MONGOMS_SYSTEM_BINARY = cachedBinary;
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGO_URI = `${mongoServer.getUri()}store_test`;
  process.env.JWT_SECRET = 'store_auth_secret_used_only_for_test';
  await mongoose.connect(process.env.MONGO_URI);
  const admin = await mongoose.connection.collection('users').insertOne({ name: 'Store Admin', isAdmin: true });
  adminId = admin.insertedId;
  adminToken = jwt.sign({ id: adminId }, process.env.JWT_SECRET);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Accounting API behind the existing admin session', () => {
  it('rejects requests without a session and non-admin store users', async () => {
    await request(app).get('/api/accounting/dashboard').expect(401);
    const shopper = await mongoose.connection.collection('users').insertOne({ name: 'Shopper', isAdmin: false });
    const shopperToken = jwt.sign({ id: shopper.insertedId }, process.env.JWT_SECRET);
    await request(app)
      .get('/api/accounting/dashboard')
      .set('Authorization', `Bearer ${shopperToken}`)
      .expect(401);
  });

  it('keeps every accounting model in an accounting_ collection of the shared database', () => {
    const models = Object.values(accountingModels);
    expect(models.every(({ collection }) => collection.name.startsWith('accounting_'))).toBe(true);
    expect(models.every(({ db }) => db === mongoose.connection)).toBe(true);
  });

  it('lets an admin use accounting with the existing token without touching store data', async () => {
    await mongoose.connection.collection('orders').insertOne({ totalPrice: 42 });
    await request(app)
      .get('/api/accounting/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const transaction = await request(app)
      .post('/api/accounting/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'income',
        category: 'manual-entry',
        description: 'Cash received',
        amount: 125,
        account: 'cash',
      })
      .expect(201);

    expect(transaction.body.amount).toBe(125);
    expect(String(transaction.body.createdBy)).toBe(String(adminId));
    expect(await AccountingTransaction.countDocuments()).toBe(1);
    expect((await AccountingAuditLog.findOne().lean()).actorName).toBe('Store Admin');
    expect(await mongoose.connection.collection('orders').countDocuments()).toBe(1);
    expect(await mongoose.connection.db.listCollections({ name: 'accounting_transactions' }).hasNext()).toBe(true);
  });
});
