export class AccountingError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'AccountingError';
    this.status = status;
  }
}

export const fail = (message, status = 400) => {
  throw new AccountingError(message, status);
};

export const need = (condition, message, status = 400) => {
  if (!condition) fail(message, status);
};

// Runs accounting writes one at a time so checks and writes never interleave.
let queue = Promise.resolve();
export const withLock = (task) => {
  const run = queue.then(() => task());
  queue = run.catch(() => {});
  return run;
};
