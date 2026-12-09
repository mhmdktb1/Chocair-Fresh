import { AccountingParty } from '../models/accountingModels.js';
import { CURRENCIES, formatMinor, isCurrency, parseAmount, toMajor } from '../utils/money.js';
import { isValidDate } from '../utils/dates.js';
import { fail, need } from '../utils/errors.js';
import {
  outstanding,
  registerDayMinor,
  registerFloatMinor,
  sumEffects,
  minorByCurrency,
  treasuryMinor,
} from './balanceService.js';

const SOURCES = ['register', 'treasury'];
const SUPPLIER_TYPES = ['wholesale', 'supplier'];
const DEBT_LEDGER = { wholesale: 'payable', supplier: 'payable', customer: 'receivable', landlord: 'landlord' };

const effect = (ledger, opType, currency, amount, date, party = null, category = '') => (
  { ledger, opType, party, currency, amount, date, category }
);

const text = (value, max = 300) => String(value ?? '').trim().slice(0, max);

const readCurrency = (body) => {
  need(isCurrency(body.currency), 'اختر العملة (دولار أو ليرة)');
  return body.currency;
};

const readAmount = (value, currency, label = 'المبلغ', { allowZero = false } = {}) => {
  const minor = parseAmount(value, currency);
  need(minor !== null, `${label} غير صالح`);
  need(allowZero ? minor >= 0 : minor > 0, `${label} يجب أن يكون أكبر من صفر`);
  return minor;
};

const readSource = (body) => {
  need(SOURCES.includes(body.source), 'اختر مصدر المبلغ: الصندوق اليومي أو الخزنة');
  return body.source;
};

// Cash paid from the register is added back into daily sales at closing; treasury cash is not.
const payout = (source, opType, currency, amount, date, party, category = '') => (
  source === 'register'
    ? effect('register_out', opType, currency, amount, date, party, category)
    : effect('treasury', opType, currency, -amount, date, party, category)
);

const loadParty = async (id, types) => {
  need(id, 'اختر الطرف المعني');
  const party = await AccountingParty.findById(id);
  need(party, 'الطرف غير موجود', 404);
  need(types.includes(party.type), 'هذا الطرف لا يناسب هذه العملية');
  need(party.active, `«${party.name}» موقوف. فعّله أولاً من صفحة الأطراف`);
  return party;
};

const checkOutstanding = async (party, ledger, currency, amount, ctx) => {
  const owed = await outstanding(party._id, ledger, currency, ctx.excludeOpId);
  need(owed > 0, `لا يوجد رصيد مستحق على «${party.name}» بهذه العملة`);
  need(amount <= owed, `المبلغ أكبر من المتبقي (${formatMinor(owed, currency)})`);
};

const base = (type, ctx, body, extra) => ({
  type,
  note: text(body.note),
  party: null,
  partyName: '',
  currency: null,
  amount: null,
  ...extra,
});

const builders = {
  async purchase(body, ctx, date) {
    const party = await loadParty(body.partyId, SUPPLIER_TYPES);
    const currency = readCurrency(body);
    const total = readAmount(body.total, currency, 'قيمة الفاتورة');
    const paidNow = readAmount(body.paidNow ?? 0, currency, 'المبلغ المدفوع', { allowZero: true });
    need(paidNow <= total, 'المدفوع أكبر من قيمة الفاتورة');
    const effects = [
      effect('purchases', 'purchase', currency, total, date, party._id),
      effect('payable', 'purchase', currency, total, date, party._id),
    ];
    let source = null;
    if (paidNow > 0) {
      source = readSource(body);
      effects.push(effect('payable', 'purchase', currency, -paidNow, date, party._id));
      effects.push(payout(source, 'purchase', currency, paidNow, date, party._id));
    }
    return base('purchase', ctx, body, {
      summary: `شراء من ${party.name}`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(total, currency),
      payload: { partyId: String(party._id), currency, total: toMajor(total, currency), paidNow: toMajor(paidNow, currency), source },
      effects,
    });
  },

  async supplier_payment(body, ctx, date) {
    const party = await loadParty(body.partyId, SUPPLIER_TYPES);
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    const source = readSource(body);
    await checkOutstanding(party, 'payable', currency, amount, ctx);
    return base('supplier_payment', ctx, body, {
      summary: `دفع إلى ${party.name}`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency), source },
      effects: [
        effect('payable', 'supplier_payment', currency, -amount, date, party._id),
        payout(source, 'supplier_payment', currency, amount, date, party._id),
      ],
    });
  },

  async expense(body, ctx, date) {
    const category = text(body.category, 40);
    need(category, 'اكتب نوع المصروف');
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    const source = readSource(body);
    return base('expense', ctx, body, {
      summary: `مصروف: ${category}`,
      currency,
      amount: toMajor(amount, currency),
      payload: { category, currency, amount: toMajor(amount, currency), source },
      effects: [
        effect('expenses', 'expense', currency, amount, date, null, category),
        payout(source, 'expense', currency, amount, date, null, category),
      ],
    });
  },

  async customer_debt(body, ctx, date) {
    const party = await loadParty(body.partyId, ['customer']);
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    return base('customer_debt', ctx, body, {
      summary: `دين على ${party.name}`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency) },
      effects: [
        effect('receivable', 'customer_debt', currency, amount, date, party._id),
        effect('credit_sales', 'customer_debt', currency, amount, date, party._id),
      ],
    });
  },

  async customer_payment(body, ctx, date) {
    const party = await loadParty(body.partyId, ['customer']);
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    await checkOutstanding(party, 'receivable', currency, amount, ctx);
    return base('customer_payment', ctx, body, {
      summary: `تحصيل من ${party.name}`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency) },
      effects: [
        effect('receivable', 'customer_payment', currency, -amount, date, party._id),
        effect('treasury', 'customer_payment', currency, amount, date, party._id),
      ],
    });
  },

  async employee_payment(body, ctx, date) {
    const party = await loadParty(body.partyId, ['employee']);
    const currency = party.salaryCurrency || 'USD';
    const amount = readAmount(body.amount, currency);
    const source = readSource(body);
    return base('employee_payment', ctx, body, {
      summary: `دفعة للموظف ${party.name}`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency), source },
      effects: [
        effect('salary_paid', 'employee_payment', currency, amount, date, party._id),
        payout(source, 'employee_payment', currency, amount, date, party._id),
      ],
    });
  },

  async owner_withdrawal(body, ctx, date) {
    const party = await loadParty(body.partyId, ['owner']);
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    const source = readSource(body);
    return base('owner_withdrawal', ctx, body, {
      summary: `سحب ${party.name}`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency), source },
      effects: [
        effect('owner_withdrawn', 'owner_withdrawal', currency, amount, date, party._id),
        payout(source, 'owner_withdrawal', currency, amount, date, party._id),
      ],
    });
  },

  async landlord_take(body, ctx, date) {
    const party = await loadParty(body.partyId, ['landlord']);
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    const source = readSource(body);
    return base('landlord_take', ctx, body, {
      summary: `أخذ ${party.name} مبلغاً`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency), source },
      effects: [
        effect('landlord', 'landlord_take', currency, amount, date, party._id),
        payout(source, 'landlord_take', currency, amount, date, party._id),
      ],
    });
  },

  async landlord_settle(body, ctx, date) {
    const party = await loadParty(body.partyId, ['landlord']);
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    await checkOutstanding(party, 'landlord', currency, amount, ctx);
    return base('landlord_settle', ctx, body, {
      summary: `تسوية من ${party.name}`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency) },
      effects: [
        effect('landlord', 'landlord_settle', currency, -amount, date, party._id),
        effect('treasury', 'landlord_settle', currency, amount, date, party._id),
      ],
    });
  },

  async treasury_other(body, ctx, date) {
    need(['in', 'out'].includes(body.direction), 'اختر إيداع أو سحب');
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    const reason = text(body.note);
    need(reason.length >= 3, 'اكتب سبب الحركة');
    const sign = body.direction === 'in' ? 1 : -1;
    return base('treasury_other', ctx, body, {
      summary: `${body.direction === 'in' ? 'إيداع آخر في الخزنة' : 'سحب آخر من الخزنة'}: ${reason}`,
      currency,
      amount: toMajor(amount, currency),
      payload: { direction: body.direction, currency, amount: toMajor(amount, currency) },
      effects: [effect('treasury', 'treasury_other', currency, sign * amount, date, null, reason)],
    });
  },

  async opening_balance(body, ctx, date) {
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    if (body.kind === 'treasury') {
      return base('opening_balance', ctx, body, {
        summary: 'رصيد افتتاحي: الخزنة',
        currency,
        amount: toMajor(amount, currency),
        payload: { kind: 'treasury', currency, amount: toMajor(amount, currency) },
        effects: [effect('treasury', 'opening_balance', currency, amount, date, null, 'رصيد افتتاحي')],
      });
    }
    need(body.kind === 'party', 'اختر نوع الرصيد الافتتاحي');
    const party = await loadParty(body.partyId, Object.keys(DEBT_LEDGER));
    return base('opening_balance', ctx, body, {
      summary: `رصيد افتتاحي: ${party.name}`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { kind: 'party', partyId: String(party._id), currency, amount: toMajor(amount, currency) },
      effects: [effect(DEBT_LEDGER[party.type], 'opening_balance', currency, amount, date, party._id, 'رصيد افتتاحي')],
    });
  },

  async register_float(body, ctx, date) {
    const current = await registerFloatMinor({ excludeOpId: ctx.excludeOpId });
    const adjustTreasury = body.adjustTreasury !== false;
    const effects = [];
    const payload = { adjustTreasury, target: {} };
    CURRENCIES.forEach((currency) => {
      const raw = body.target?.[currency];
      if (raw === '' || raw === null || raw === undefined) return;
      const target = readAmount(raw, currency, `العهدة (${currency})`, { allowZero: true });
      payload.target[currency] = toMajor(target, currency);
      const delta = target - current[currency];
      if (delta === 0) return;
      effects.push(effect('register_float', 'register_float', currency, delta, date));
      if (adjustTreasury) effects.push(effect('treasury', 'register_float', currency, -delta, date, null, 'عهدة الصندوق'));
    });
    need(effects.length > 0, 'العهدة الحالية مطابقة، لا يوجد تغيير');
    return base('register_float', ctx, body, { summary: 'تعديل العهدة الثابتة في الصندوق', payload, effects });
  },

  async daily_closing(body, ctx, date) {
    const floats = await registerFloatMinor({ dateTo: date, excludeOpId: ctx.excludeOpId });
    const day = await registerDayMinor(date, ctx.excludeOpId);
    const effects = [];
    const closing = {};
    const counted = {};
    CURRENCIES.forEach((currency) => {
      const raw = body.counted?.[currency];
      const blank = raw === '' || raw === null || raw === undefined;
      need(!blank || floats[currency] === 0, `أدخل المبلغ المعدود في الصندوق بعملة ${currency === 'USD' ? 'الدولار' : 'الليرة'}`);
      const countedMinor = blank ? 0 : readAmount(raw, currency, 'المبلغ المعدود', { allowZero: true });
      const collection = countedMinor - floats[currency];
      const sales = collection + day.payouts[currency] + day.newDebts[currency];
      need(sales >= 0, `مبيعات ${currency === 'USD' ? 'الدولار' : 'الليرة'} المحسوبة سالبة (${formatMinor(sales, currency)}). راجع المبلغ المعدود أو المدفوعات المسجلة`);
      counted[currency] = toMajor(countedMinor, currency);
      closing[currency] = {
        counted: toMajor(countedMinor, currency),
        float: toMajor(floats[currency], currency),
        collection: toMajor(collection, currency),
        payouts: toMajor(day.payouts[currency], currency),
        newDebts: toMajor(day.newDebts[currency], currency),
        sales: toMajor(sales, currency),
      };
      if (collection !== 0) effects.push(effect('treasury', 'daily_closing', currency, collection, date, null, 'تحصيل الصندوق'));
      if (sales !== 0) effects.push(effect('sales', 'daily_closing', currency, sales, date));
    });
    return base('daily_closing', ctx, body, {
      summary: `إقفال يوم ${date}`,
      payload: { counted, closing },
      effects,
    });
  },

  async stocktake(body, ctx, date) {
    const effects = [];
    const inventory = {};
    const countedTreasury = {};
    const snapshot = {};
    const options = { dateTo: date, excludeOpId: ctx.excludeOpId };
    const [treasury, receivables, landlord, payables] = await Promise.all([
      treasuryMinor(options),
      sumEffects({ ledgers: ['receivable'], ...options }).then(minorByCurrency),
      sumEffects({ ledgers: ['landlord'], ...options }).then(minorByCurrency),
      sumEffects({ ledgers: ['payable'], ...options }).then(minorByCurrency),
    ]);
    CURRENCIES.forEach((currency) => {
      const rawInventory = body.inventory?.[currency];
      const inventoryMinor = rawInventory === '' || rawInventory == null
        ? 0
        : readAmount(rawInventory, currency, 'قيمة المخزون', { allowZero: true });
      const rawCount = body.countedTreasury?.[currency];
      let treasuryAfter = treasury[currency];
      if (rawCount !== '' && rawCount != null) {
        const counted = readAmount(rawCount, currency, 'مبلغ الخزنة المعدود', { allowZero: true });
        countedTreasury[currency] = toMajor(counted, currency);
        const adjustment = counted - treasury[currency];
        if (adjustment !== 0) effects.push(effect('treasury', 'stocktake', currency, adjustment, date, null, 'تسوية جرد الخزنة'));
        treasuryAfter = counted;
      }
      inventory[currency] = toMajor(inventoryMinor, currency);
      snapshot[currency] = {
        treasury: toMajor(treasuryAfter, currency),
        receivables: toMajor(receivables[currency], currency),
        landlord: toMajor(landlord[currency], currency),
        payables: toMajor(payables[currency], currency),
        inventory: toMajor(inventoryMinor, currency),
        capital: toMajor(treasuryAfter + receivables[currency] + landlord[currency] + inventoryMinor - payables[currency], currency),
      };
    });
    return base('stocktake', ctx, body, {
      summary: `جرد رأس المال (${date})`,
      payload: { inventory, countedTreasury, snapshot },
      effects,
    });
  },
};

export const buildOperation = async (type, body, ctx) => {
  const builder = builders[type];
  if (!builder) fail('نوع العملية غير معروف');
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const date = input.date || ctx.today;
  need(isValidDate(date), 'التاريخ غير صالح');
  need(date <= ctx.today, 'لا يمكن تسجيل عملية بتاريخ مستقبلي');
  const built = await builder(input, ctx, date);
  return { ...built, date };
};
