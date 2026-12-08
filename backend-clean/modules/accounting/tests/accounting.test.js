import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../../../server.js';
import User from '../../../models/userModel.js';
import generateToken from '../../../utils/generateToken.js';

let mongoServer;
let adminToken;

beforeAll(async () => {
  process.env.JWT_SECRET = 'existing_ecommerce_jwt_secret_for_test';
  mongoServer = await MongoMemoryServer.create();
  process.env.ACCOUNTING_MONGO_URI = mongoServer.getUri();
  await mongoose.connect(mongoServer.getUri(), { dbName: 'chocair_fresh_test' });

  const admin = await User.create({ name: 'Accounting Admin', phone: '+96170000001', isAdmin: true });
  adminToken = generateToken(admin._id);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('isolated accounting API', () => {
  it('blocks every accounting endpoint before an accounting session', async () => {
    const response = await request(app).get('/api/accounting/dashboard');
    expect(response.status).toBe(401);
  });

  it('does not accept the existing ecommerce JWT directly', async () => {
    const ecommerceJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEyMyIsInNjb3BlIjoiZWNvbW1lcmNlIn0.invalid';
    const response = await request(app)
      .get('/api/accounting/dashboard')
      .set('Authorization', `Bearer ${ecommerceJwt}`);
    expect(response.status).toBe(401);
  });

  it('opens an accounting session in production when only JWT_SECRET is configured', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.ACCOUNTING_JWT_SECRET;
    process.env.JWT_SECRET = 'existing_ecommerce_jwt_secret_for_test';

    const session = await request(app)
      .post('/api/accounting/auth/admin-session')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(session.status).toBe(200);

    process.env.NODE_ENV = 'test';
  });

  it('opens an accounting session for an admin and creates a transaction', async () => {
    process.env.NODE_ENV = 'test';
    const session = await request(app)
      .post('/api/accounting/auth/admin-session')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(session.status).toBe(200);

    const response = await request(app)
      .post('/api/accounting/transactions')
      .set('Authorization', `Bearer ${session.body.token}`)
      .send({ type: 'income', category: 'manual_sale', amount: 125, direction: 'in', account: 'cash' });
    expect(response.status).toBe(201);

    const dashboard = await request(app)
      .get('/api/accounting/dashboard')
      .set('Authorization', `Bearer ${session.body.token}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.totals.income).toBe(125);
  });
});
