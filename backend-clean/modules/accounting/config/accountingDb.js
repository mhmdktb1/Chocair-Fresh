import mongoose from 'mongoose';

export const connectAccountingDB = async () => {
  const connection = mongoose.connection;
  if (connection.readyState === 2) {
    await connection.asPromise();
  }

  if (connection.readyState !== 1) {
    const message = process.env.MONGO_URI
      ? 'The MongoDB connection is not ready'
      : 'MONGO_URI is not configured';
    throw Object.assign(new Error(message), { status: 503 });
  }

  return connection;
};

export default mongoose.connection;
