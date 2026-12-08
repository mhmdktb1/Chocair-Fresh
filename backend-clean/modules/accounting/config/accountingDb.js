import mongoose from 'mongoose';

const accountingConnection = mongoose.createConnection();

const getAccountingUri = () => {
  if (process.env.ACCOUNTING_MONGO_URI) return process.env.ACCOUNTING_MONGO_URI;

  const uri = process.env.MONGO_URI;
  if (!uri) return null;

  try {
    const parsed = new URL(uri);
    parsed.pathname = '/chocair_accounting';
    return parsed.toString();
  } catch {
    const queryIndex = uri.indexOf('?');
    const base = queryIndex >= 0 ? uri.slice(0, queryIndex) : uri;
    const query = queryIndex >= 0 ? uri.slice(queryIndex) : '';
    const slash = base.lastIndexOf('/');
    return `${slash >= 0 ? base.slice(0, slash) : base}/chocair_accounting${query}`;
  }
};

export const connectAccountingDB = async () => {
  if (accountingConnection.readyState === 1) return accountingConnection;
  const uri = getAccountingUri();
  if (!uri) {
    console.error('❌ Accounting database URI is not configured');
    return null;
  }

  try {
    await accountingConnection.openUri(uri, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
      retryWrites: true,
      retryReads: true,
    });
    console.log(`✅ Accounting MongoDB isolated database connected (${accountingConnection.name})`);
  } catch (error) {
    console.error(`❌ Accounting database connection failed: ${error.message}`);
  }
  return accountingConnection;
};

export { accountingConnection, getAccountingUri };
