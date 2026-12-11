export const COLORS = {
  sales: '#15803d',
  cash: '#16a34a',
  credit: '#86efac',
  purchases: '#ea580c',
  expenses: '#dc2626',
  profit: '#2563eb',
  balance: '#7c3aed',
  muted: '#94a3b8',
};

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export const bucketLabel = (key, group, long = false) => {
  if (group === 'month') {
    const month = MONTHS[Number(key.slice(5, 7)) - 1];
    return long ? `${month} ${key.slice(0, 4)}` : month;
  }
  if (group === 'week') return long ? `أسبوع ${key}` : key.slice(5).replace('-', '/');
  return long ? key : key.slice(8);
};
