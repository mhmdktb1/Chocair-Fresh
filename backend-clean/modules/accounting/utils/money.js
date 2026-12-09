export const CURRENCIES = ['USD', 'LBP'];

// USD is stored in cents, LBP in whole pounds, so every balance is an exact integer.
const FACTOR = { USD: 100, LBP: 1 };
const MAX_MINOR = 1e13;

export const isCurrency = (value) => CURRENCIES.includes(value);

export const parseAmount = (value, currency) => {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const minor = Math.round(number * FACTOR[currency]);
  return Math.abs(minor) <= MAX_MINOR ? minor : null;
};

export const toMajor = (minor, currency) => minor / FACTOR[currency];

export const emptyMoney = () => ({ USD: 0, LBP: 0 });

export const formatMoney = (major, currency) => {
  const sign = major < 0 ? '-' : '';
  const value = Math.abs(major);
  return currency === 'USD'
    ? `${sign}$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${sign}${value.toLocaleString('en-US')} ل.ل`;
};

export const formatMinor = (minor, currency) => formatMoney(toMajor(minor, currency), currency);
