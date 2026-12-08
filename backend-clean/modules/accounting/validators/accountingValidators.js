export const validateLogin = (body = {}) => {
  if (!body.username || !body.password) return 'Username and password are required';
  return null;
};

export const validateMoneyRecord = (body = {}) => {
  if (body.amount !== undefined && (!Number.isFinite(Number(body.amount)) || Number(body.amount) < 0)) return 'Amount must be zero or greater';
  return null;
};

export const validateParty = (body = {}) => {
  if (!String(body.name || '').trim()) return 'Name is required';
  return validateMoneyRecord(body);
};
