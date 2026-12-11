import { formatMinor, toMajor } from '../utils/money.js';

const verb = (amount) => (amount > 0 ? 'يزيد' : 'ينقص');

const landlordLine = (e, money, who) => {
  const component = e.category;
  const credit = e.amount > 0;
  switch (component) {
    case 'rent': return credit
      ? `الإيجار: دفعة مقدمة تخفّض المستحق للمؤجّر ${money}`
      : `الإيجار المستحق للمؤجّر: يزيد ${money}`;
    case 'electricity': return credit
      ? `حصة الكهرباء على المؤجّر: تزيد ${money}`
      : `حصة الكهرباء على المؤجّر: تنقص ${money}`;
    case 'opening': return `رصيد افتتاحي: ${credit ? 'المؤجّر مدين لنا' : 'نحن ندين للمؤجّر'} ${money}`;
    default: return credit
      ? `قرض/سحب على ${who || 'المؤجّر'}: يزيد ${money}`
      : `قرض/سحب على ${who || 'المؤجّر'}: ينقص ${money}`;
  }
};

export const describeEffect = (e, names) => {
  const money = formatMinor(Math.abs(e.amount), e.currency);
  const who = names.get(String(e.party)) || '';
  switch (e.ledger) {
    case 'treasury': return `الخزنة: ${e.amount > 0 ? 'تزيد' : 'تنقص'} ${money}`;
    case 'register_out': return `الصندوق اليومي: دفع ${money} (يُضاف إلى مبيعات اليوم عند الإقفال)`;
    case 'register_in': return `الصندوق اليومي: دخل ${money} (ليس مبيعات، يُخصم من مبيعات اليوم عند الإقفال)`;
    case 'register_float': return `العهدة الثابتة: ${e.amount > 0 ? 'تزيد' : 'تنقص'} ${money}`;
    case 'payable': return `دين ${who}: ${verb(e.amount)} ${money}`;
    case 'receivable': return `دين الزبون ${who}: ${verb(e.amount)} ${money}`;
    case 'landlord': return landlordLine(e, money, who);
    case 'purchases': return `المشتريات: +${money}`;
    case 'sales': return `مبيعات اليوم: +${money}`;
    case 'credit_sales': return `مبيعات بالدين: +${money} (تُحسب ضمن مبيعات اليوم)`;
    case 'expenses': return `المصاريف${e.category ? ` (${e.category})` : ''}: +${money}`;
    case 'salary_paid': return `المسدَّد من راتب ${who}: +${money}`;
    case 'owner_withdrawn': return `مسحوبات ${who}: +${money}`;
    default: return money;
  }
};

export const presentOperation = (op, names, { detail = false } = {}) => ({
  id: String(op._id),
  type: op.type,
  date: op.date,
  status: op.status,
  summary: op.summary,
  note: op.note,
  party: op.party ? { id: String(op.party), name: op.partyName } : null,
  currency: op.currency,
  amount: op.amount,
  payload: op.payload,
  effects: op.effects.map((e) => ({
    ledger: e.ledger,
    party: e.party ? String(e.party) : null,
    currency: e.currency,
    amount: toMajor(e.amount, e.currency),
    category: e.category,
    date: e.date,
  })),
  impact: op.effects.map((e) => describeEffect(e, names)),
  revisionCount: (op.revisions || []).length,
  ...(detail ? { revisions: op.revisions || [] } : {}),
  voidedAt: op.voidedAt,
  voidReason: op.voidReason,
  createdAt: op.createdAt,
  updatedAt: op.updatedAt,
});
