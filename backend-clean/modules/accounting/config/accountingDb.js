import mongoose from 'mongoose';

const accountingConnection = mongoose.createConnection();

const databaseName = (value) => {
  if (!value) return null;
  return new URL(value).pathname.replace(/^\/+/, '').split('/')[0] || null;
};

export const connectAccountingDB = async () => {
  const uri = process.env.ACCOUNTING_MONGO_URI;
  if (!uri) {
    throw Object.assign(new Error('ACCOUNTING_MONGO_URI is not configured'), { status: 503 });
  }

  try {
    if (databaseName(uri) === databaseName(process.env.MONGO_URI)) {
      throw Object.assign(new Error('Accounting must use a database separate from MONGO_URI'), { status: 503 });
    }
  } catch (error) {
    if (error.status) throw error;
    throw Object.assign(new Error('ACCOUNTING_MONGO_URI is invalid'), { status: 503 });
  }

  if (accountingConnection.readyState === 1) return accountingConnection;
  if (accountingConnection.readyState === 2) {
    await accountingConnection.asPromise();
    return accountingConnection;
  }

  await accountingConnection.openUri(uri, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
    retryWrites: true,
    retryReads: true,
  });
  return accountingConnection;
};

export default accountingConnection;
