import { AccountingParty } from '../models/accountingModels.js';
import { isCurrency, parseAmount } from '../utils/money.js';
import { need } from '../utils/errors.js';

export const SOURCES = ['register', 'treasury'];

export const effect = (ledger, opType, currency, amount, date, party = null, category = '') => (
  { ledger, opType, party, currency, amount, date, category }
);

export const text = (value, max = 300) => String(value ?? '').trim().slice(0, max);

export const readCurrency = (body) => {
  need(isCurrency(body.currency), 'اختر العملة (دولار أو ليرة)');
  return body.currency;
};

export const readAmount = (value, currency, label = 'المبلغ', { allowZero = false } = {}) => {
  const minor = parseAmount(value, currency);
  need(minor !== null, `${label} غير صالح`);
  need(allowZero ? minor >= 0 : minor > 0, `${label} يجب أن يكون أكبر من صفر`);
  return minor;
};

export const readSource = (body) => {
  need(SOURCES.includes(body.source), 'اختر مصدر المبلغ: الصندوق اليومي أو الخزنة');
  return body.source;
};

// Cash paid from the register is added back into daily sales at closing; treasury cash is not.
export const payout = (source, opType, currency, amount, date, party, category = '') => (
  source === 'register'
    ? effect('register_out', opType, currency, amount, date, party, category)
    : effect('treasury', opType, currency, -amount, date, party, category)
);

export const loadParty = async (id, types) => {
  need(id, 'اختر الطرف المعني');
  const party = await AccountingParty.findById(id);
  need(party, 'الطرف غير موجود', 404);
  need(types.includes(party.type), 'هذا الطرف لا يناسب هذه العملية');
  need(party.active, `«${party.name}» موقوف. فعّله أولاً من صفحة الأطراف`);
  return party;
};

export const base = (type, ctx, body, extra) => ({
  type,
  note: text(body.note),
  party: null,
  partyName: '',
  currency: null,
  amount: null,
  ...extra,
});
