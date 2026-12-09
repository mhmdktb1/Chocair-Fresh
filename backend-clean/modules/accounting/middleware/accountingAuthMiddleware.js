import jwt from 'jsonwebtoken';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import { connectAccountingDB } from '../config/accountingDb.js';
import { AccountingUser } from '../models/accountingModels.js';
import { getAccountingJwtSecret } from '../services/accountingService.js';

export const accountingAuth = asyncHandler(async (req, res, next) => {
  await connectAccountingDB();
  const authorization = req.headers.authorization || '';
  const [scheme, token] = authorization.split(' ');
  if (scheme !== 'Bearer' || !token) {
    res.status(401);
    throw new Error('Accounting authentication required');
  }

  let decoded;
  const secret = getAccountingJwtSecret();
  try {
    decoded = jwt.verify(token, secret, { issuer: 'chocair-accounting' });
  } catch {
    res.status(401);
    throw new Error('Accounting session is invalid or expired');
  }
  if (decoded.scope !== 'accounting' || !mongoose.Types.ObjectId.isValid(decoded.sub)) {
    res.status(401);
    throw new Error('Accounting session is invalid');
  }

  const user = await AccountingUser.findOne({ _id: decoded.sub, active: true });
  if (!user) {
    res.status(401);
    throw new Error('Accounting user is inactive');
  }
  req.accountingUser = user;
  next();
});
