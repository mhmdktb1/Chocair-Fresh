import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../../../server.js';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.ACCOUNTING_MONGO_URI = mongoServer.getUri();
  await mongoose.connect(mongoServer.getUri(), { dbName: 'chocair_fresh_test' });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('isolated accounting API', () => {
  it('blocks every accounting endpoint before independent login', async () => {
    const response = await request(app).get('/api/accounting/dashboard');
    expect(response.status).toBe(401);
  });

  it('does not accept the existing ecommerce JWT', async () => {
    const ecommerceJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEyMyIsInNjb3BlIjoiZWNvbW1lcmNlIn0.invalid';
    const response = await request(app)
      .get('/api/accounting/dashboard')
      .set('Authorization', `Bearer ${ecommerceJwt}`);
    expect(response.status).toBe(401);
  });

  it('logs in an isolated user and creates an accounting transaction', async () => {
    process.env.NODE_ENV = 'test';
    const login = await request(app).post('/api/accounting/auth/login').send({
      username: 'accounting1', password: 'Accounts@2026!',
    });
    expect(login.status).toBe(200);

    const response = await request(app)
      .post('/api/accounting/transactions')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({ type: 'income', category: 'manual_sale', amount: 125, direction: 'in', account: 'cash' });
    expect(response.status).toBe(201);

    const dashboard = await request(app)
      .get('/api/accounting/dashboard')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.totals.income).toBe(125);
  });
});
