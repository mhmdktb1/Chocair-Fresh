const TIME_ZONE = 'Asia/Beirut';

export const todayLocal = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());

export const addDays = (date, days) => {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
};

export const monthStart = (date = todayLocal()) => `${date.slice(0, 7)}-01`;

export const previousMonth = (date = todayLocal()) => {
  const [year, month] = date.slice(0, 7).split('-').map(Number);
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const from = `${prev.year}-${String(prev.month).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(prev.year, prev.month, 0)).getUTCDate();
  return { from, to: `${prev.year}-${String(prev.month).padStart(2, '0')}-${String(last).padStart(2, '0')}` };
};

export const CURRENCY_LABEL = { USD: 'دولار', LBP: 'ليرة' };
export const CURRENCY_OPTIONS = [
  { value: 'USD', label: '$ دولار' },
  { value: 'LBP', label: 'ل.ل ليرة' },
];

export const formatMoney = (value, currency) => {
  const number = Number(value) || 0;
  const sign = number < 0 ? '-' : '';
  const absolute = Math.abs(number);
  return currency === 'USD'
    ? `${sign}$${absolute.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${sign}${absolute.toLocaleString('en-US')} ل.ل`;
};

export const formatInput = (value) => {
  const cleaned = String(value ?? '').replace(/[^\d.]/g, '');
  if (!cleaned) return '';
  const [whole, ...rest] = cleaned.split('.');
  const grouped = Number(whole || 0).toLocaleString('en-US');
  return rest.length ? `${grouped}.${rest.join('').slice(0, 2)}` : grouped;
};

export const parseInput = (value) => String(value ?? '').replace(/,/g, '');

export const dateLabel = (date) => {
  if (!date) return '';
  const today = todayLocal();
  if (date === today) return 'اليوم';
  if (date === addDays(today, -1)) return 'أمس';
  return new Date(`${date}T00:00:00`).toLocaleDateString('ar-LB', { day: 'numeric', month: 'long', year: date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' });
};

export const hasMoney = (money) => Boolean(money) && (Math.abs(money.USD) > 0 || Math.abs(money.LBP) > 0);
