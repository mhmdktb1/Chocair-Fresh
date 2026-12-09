const text = (value, max = 200) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
const amount = (value) => Number.isFinite(Number(value)) && Number(value) > 0;
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const validateLogin = (body = {}) => {
  if (!isRecord(body)) return 'A valid username and password are required';
  return text(body.username, 80) && typeof body.password === 'string' && body.password.length >= 1 && body.password.length <= 200
    ? null
    : 'A valid username and password are required';
};

export const validateTransaction = (body = {}) => {
  if (!isRecord(body)) return 'A transaction record is required';
  if (!['income', 'expense'].includes(body.type)) return 'Transaction type must be income or expense';
  if (!text(body.category, 80) || !text(body.description, 300)) return 'Category and description are required';
  if (!amount(body.amount)) return 'Amount must be greater than zero';
  if (!['cash', 'safe', 'bank'].includes(body.account)) return 'Account must be cash, safe, or bank';
  if (body.counterparty != null && typeof body.counterparty !== 'string') return 'Counterparty must be text';
  if (body.transactionDate && Number.isNaN(Date.parse(body.transactionDate))) return 'Transaction date is invalid';
  return null;
};

export const validateParty = (body = {}) => (
  isRecord(body) && text(body.name, 160) ? null : 'Name is required'
);

export const validateDebt = (body = {}) => {
  if (!isRecord(body)) return 'A debt record is required';
  if (!text(body.name, 160)) return 'Name is required';
  if (!['owed_to_us', 'we_owe'].includes(body.direction)) return 'Debt direction is invalid';
  if (!amount(body.amount)) return 'Amount must be greater than zero';
  return null;
};
