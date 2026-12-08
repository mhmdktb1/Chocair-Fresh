import jwt from 'jsonwebtoken';
import { AccountingUser } from '../models/accountingModels.js';
import { connectAccountingDB } from '../config/accountingDb.js';

export const accountingAuth = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Accounting authentication required' });
  }

  try {
    const secret = process.env.ACCOUNTING_JWT_SECRET;
    if (!secret && process.env.NODE_ENV === 'production') {
      return res.status(503).json({ message: 'Accounting authentication is not configured' });
    }
    await connectAccountingDB();
    const decoded = jwt.verify(header.slice(7), secret || 'isolated_accounting_development_secret');
    if (decoded.scope !== 'accounting') return res.status(401).json({ message: 'Invalid accounting session' });

    const user = await AccountingUser.findById(decoded.id).select('-passwordHash');
    if (!user || !user.active) return res.status(401).json({ message: 'Accounting user is not active' });

    req.accountingUser = user;
    next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired accounting session' });
  }
};
