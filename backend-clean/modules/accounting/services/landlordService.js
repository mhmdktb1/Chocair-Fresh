import { AccountingOperation, AccountingParty, AccountingSetting } from '../models/accountingModels.js';
import { CURRENCIES, emptyMoney, formatMinor, isCurrency, toMajor } from '../utils/money.js';
import { isValidMonth, monthOf, monthsBetween, todayLocal } from '../utils/dates.js';
import { need, withLock } from '../utils/errors.js';
import { COMPONENTS, COMPONENT_LABEL, componentOf } from '../utils/landlord.js';
import { base, effect, loadParty, payout, readAmount, readCurrency, readSource } from './builderKit.js';
import { landlordComponents, sumEffects } from './balanceService.js';

const SETTINGS_KEY = 'landlord';
const DEFAULTS = { currency: 'USD', rentHistory: [], electricityShopPct: 60 };

export const getLandlordSettings = async () => {
  const doc = await AccountingSetting.findOne({ key: SETTINGS_KEY }).lean();
  return { ...DEFAULTS, ...(doc?.value || {}), rentHistory: [...(doc?.value?.rentHistory || [])] };
};

const rentFor = (settings, month) => {
  const applicable = settings.rentHistory.filter((entry) => entry.from <= month);
  return applicable.length ? applicable[applicable.length - 1].amount : 0;
};

export const findLandlord = () => AccountingParty.findOne({ type: 'landlord', active: true }).sort({ createdAt: 1 });

const loadLandlord = async (body) => (
  body.partyId ? loadParty(body.partyId, ['landlord']) : loadParty((await findLandlord())?._id, ['landlord'])
);

let ensuredKey = null;
let settingsVersion = 0;

export const invalidateRentAccrualCache = () => {
  settingsVersion += 1;
  ensuredKey = null;
};

export const rentAccrualMonths = (settings, current) => {
  if (!settings.rentHistory.length) return [];
  const first = [settings.rentHistory[0].from, settings.accrueFrom].filter(Boolean).sort().at(-1);
  return first <= current ? monthsBetween(first, current) : [];
};

// Rent is a monthly accrual: expense + amount we owe the landlord, created once per month even if unpaid.
const ensureRent = async () => {
  const settings = await getLandlordSettings();
  if (!settings.rentHistory.length) return;
  const landlord = await findLandlord();
  if (!landlord) return;
  const current = monthOf(todayLocal());
  const months = rentAccrualMonths(settings, current);
  if (!months.length) return;
  const keys = months.map((month) => `rent:${month}`);
  const existing = new Set((await AccountingOperation.find({ accrualKey: { $in: keys } }).select('accrualKey').lean()).map((op) => op.accrualKey));
  for (const month of months) {
    if (existing.has(`rent:${month}`)) continue;
    const amount = rentFor(settings, month);
    if (!amount) continue;
    const date = `${month}-01`;
    try {
      await AccountingOperation.create({
        type: 'landlord_rent',
        date,
        summary: `إيجار شهر ${month}`,
        note: '',
        party: landlord._id,
        partyName: landlord.name,
        currency: settings.currency,
        amount: toMajor(amount, settings.currency),
        payload: { month, amount: toMajor(amount, settings.currency), auto: true },
        effects: [
          effect('expenses', 'landlord_rent', settings.currency, amount, date, landlord._id, 'إيجار'),
          effect('landlord', 'landlord_rent', settings.currency, -amount, date, landlord._id, 'rent'),
        ],
        accrualKey: `rent:${month}`,
        createdByName: 'النظام',
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
};

export const ensureRentAccruals = () => {
  const key = `${todayLocal()}|${settingsVersion}`;
  if (ensuredKey === key) return Promise.resolve();
  return withLock(async () => {
    await ensureRent();
    ensuredKey = key;
  });
};

const presentSettings = (settings) => {
  const history = settings.rentHistory.map((entry) => ({ from: entry.from, amount: toMajor(entry.amount, settings.currency) }));
  const current = monthOf(todayLocal());
  return {
    currency: settings.currency,
    electricityShopPct: settings.electricityShopPct,
    rentHistory: history,
    rentStart: history[0]?.from || null,
    rentAmount: rentFor({ rentHistory: settings.rentHistory }, current) ? toMajor(rentFor(settings, current), settings.currency) : null,
    accrueFrom: settings.accrueFrom || null,
  };
};

export const readLandlordSettings = async () => presentSettings(await getLandlordSettings());

export const saveLandlordSettings = (body, user, audit) => withLock(async () => {
  const input = body && typeof body === 'object' ? body : {};
  const settings = await getLandlordSettings();
  const hasHistory = settings.rentHistory.length > 0;
  if (input.currency !== undefined) {
    need(isCurrency(input.currency), 'العملة غير صالحة');
    need(!hasHistory || input.currency === settings.currency, 'لا يمكن تغيير عملة الإيجار بعد بدء احتسابه');
    settings.currency = input.currency;
  }
  if (input.electricityShopPct !== undefined && input.electricityShopPct !== '') {
    const pct = Number(input.electricityShopPct);
    need(Number.isInteger(pct) && pct >= 0 && pct <= 100, 'نسبة الكهرباء يجب أن تكون بين 0 و100');
    settings.electricityShopPct = pct;
  }
  let note = '';
  if (input.rentAmount !== undefined && input.rentAmount !== '') {
    const amount = readAmount(input.rentAmount, settings.currency, 'الإيجار الشهري');
    const from = isValidMonth(input.rentFrom) ? input.rentFrom : monthOf(todayLocal());
    need(from <= monthOf(todayLocal()), 'لا يمكن بدء الإيجار من شهر مستقبلي');
    const history = settings.rentHistory.filter((entry) => entry.from !== from);
    history.push({ from, amount });
    settings.rentHistory = history.sort((a, b) => a.from.localeCompare(b.from));
    const accrued = await AccountingOperation.find({ type: 'landlord_rent', accrualKey: { $gte: `rent:${from}` } }).select('accrualKey').lean();
    if (accrued.length) note = 'الأشهر المسجلة سابقاً لم تتغير. لتصحيح شهر محدد افتحه من السجل وعدّل مبلغه.';
  }
  await AccountingSetting.updateOne({ key: SETTINGS_KEY }, { $set: { value: settings } }, { upsert: true });
  invalidateRentAccrualCache();
  await ensureRent();
  ensuredKey = `${todayLocal()}|${settingsVersion}`;
  await audit(user, 'landlord.settings', 'setting', SETTINGS_KEY, { pct: settings.electricityShopPct });
  return { ...presentSettings(settings), note };
});

const owedMessage = (component) => `لا يوجد رصيد «${COMPONENT_LABEL[component]}» قائم بهذه العملة`;

const requireComponent = (components, currency, component, amount) => {
  const owed = components[currency][component];
  need(owed > 0, owedMessage(component));
  need(amount <= owed, `المبلغ أكبر من المتبقي (${formatMinor(owed, currency)})`);
};

export const landlordBuilders = {
  // Money handed to the landlord: either an advance toward rent or a separate loan/withdrawal.
  async landlord_take(body, ctx, date) {
    const party = await loadLandlord(body);
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    const source = readSource(body);
    const purpose = body.purpose === 'rent' ? 'rent' : 'loan';
    return base('landlord_take', ctx, body, {
      summary: purpose === 'rent' ? 'دفعة إيجار للمؤجّر' : 'قرض / سحب للمؤجّر',
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency), source, purpose },
      effects: [
        effect('landlord', 'landlord_take', currency, amount, date, party._id, purpose),
        payout(source, 'landlord_take', currency, amount, date, party._id),
      ],
    });
  },

  // Money coming back from the landlord, settling one specific component of the balance.
  async landlord_settle(body, ctx, date) {
    const party = await loadLandlord(body);
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    const applyTo = COMPONENTS.includes(body.applyTo) ? body.applyTo : 'loan';
    const destination = ['treasury', 'register', 'external'].includes(body.destination) ? body.destination : 'treasury';
    requireComponent(await landlordComponents(party._id, { excludeOpId: ctx.excludeOpId }), currency, applyTo, amount);
    const effects = [effect('landlord', 'landlord_settle', currency, -amount, date, party._id, applyTo)];
    if (destination === 'treasury') effects.push(effect('treasury', 'landlord_settle', currency, amount, date, party._id));
    if (destination === 'register') effects.push(effect('register_in', 'landlord_settle', currency, amount, date, party._id));
    return base('landlord_settle', ctx, body, {
      summary: `سداد من المؤجّر (${COMPONENT_LABEL[applyTo]})`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency), applyTo, destination },
      effects,
    });
  },

  // Net-off without cash: what the landlord owes us reduces the rent we owe him.
  async landlord_offset(body, ctx, date) {
    const party = await loadLandlord(body);
    const currency = readCurrency(body);
    const amount = readAmount(body.amount, currency);
    const component = ['loan', 'electricity', 'opening'].includes(body.component) ? body.component : 'loan';
    const components = await landlordComponents(party._id, { excludeOpId: ctx.excludeOpId });
    requireComponent(components, currency, component, amount);
    const rentOwed = -components[currency].rent;
    need(rentOwed > 0, 'لا يوجد إيجار مستحق للمؤجّر لمقاصته');
    need(amount <= rentOwed, `المبلغ أكبر من الإيجار المستحق (${formatMinor(rentOwed, currency)})`);
    return base('landlord_offset', ctx, body, {
      summary: `مقاصة ${COMPONENT_LABEL[component]} مع الإيجار`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(amount, currency),
      payload: { partyId: String(party._id), currency, amount: toMajor(amount, currency), component },
      effects: [
        effect('landlord', 'landlord_offset', currency, -amount, date, party._id, component),
        effect('landlord', 'landlord_offset', currency, amount, date, party._id, 'rent'),
      ],
    });
  },

  // Rent accruals are created automatically; this only lets an existing month be corrected.
  async landlord_rent(body, ctx) {
    need(ctx.excludeOpId, 'يُسجَّل الإيجار تلقائياً من إعدادات المؤجّر');
    const existing = await AccountingOperation.findById(ctx.excludeOpId).lean();
    need(existing, 'العملية غير موجودة', 404);
    const currency = existing.currency;
    const amount = readAmount(body.amount, currency, 'الإيجار');
    return {
      ...base('landlord_rent', ctx, body, {
        summary: `إيجار شهر ${existing.payload?.month}`,
        party: existing.party,
        partyName: existing.partyName,
        currency,
        amount: toMajor(amount, currency),
        payload: { month: existing.payload?.month, amount: toMajor(amount, currency), auto: existing.payload?.auto },
        effects: [
          effect('expenses', 'landlord_rent', currency, amount, existing.date, existing.party, 'إيجار'),
          effect('landlord', 'landlord_rent', currency, -amount, existing.date, existing.party, 'rent'),
        ],
      }),
      fixedDate: existing.date,
    };
  },

  // One bill, one operation: full cash out, shop share is an expense, landlord share is receivable.
  async electricity_bill(body, ctx, date) {
    const party = await loadLandlord(body);
    const currency = readCurrency(body);
    const total = readAmount(body.total, currency, 'قيمة الفاتورة');
    const source = readSource(body);
    need(isValidMonth(body.month), 'اختر شهر الفاتورة');
    need(body.month <= monthOf(ctx.today), 'لا يمكن تسجيل فاتورة لشهر مستقبلي');
    const duplicate = await AccountingOperation.findOne({
      type: 'electricity_bill',
      status: 'active',
      'payload.month': body.month,
      ...(ctx.excludeOpId ? { _id: { $ne: ctx.excludeOpId } } : {}),
    }).select('_id');
    need(!duplicate, `فاتورة كهرباء شهر ${body.month} مسجلة مسبقاً. عدّلها أو ألغِها أولاً.`, 409);
    const pct = (await getLandlordSettings()).electricityShopPct;
    const shopShare = Math.round((total * pct) / 100);
    const landlordShare = total - shopShare;
    const monthDate = `${body.month}-01`;
    const effects = [];
    if (shopShare) effects.push(effect('expenses', 'electricity_bill', currency, shopShare, monthDate, null, 'كهرباء'));
    if (landlordShare) effects.push(effect('landlord', 'electricity_bill', currency, landlordShare, monthDate, party._id, 'electricity'));
    effects.push(payout(source, 'electricity_bill', currency, total, date, party._id));
    return base('electricity_bill', ctx, body, {
      summary: `فاتورة كهرباء ${body.month}`,
      party: party._id,
      partyName: party.name,
      currency,
      amount: toMajor(total, currency),
      payload: {
        partyId: String(party._id),
        month: body.month,
        currency,
        total: toMajor(total, currency),
        source,
        pct,
        shopShare: toMajor(shopShare, currency),
        landlordShare: toMajor(landlordShare, currency),
      },
      effects,
    });
  },
};

// Full account view: components, totals per kind of movement and a running statement.
export const getLandlordAccount = async () => {
  await ensureRentAccruals();
  const landlord = await findLandlord();
  const settings = await readLandlordSettings();
  if (!landlord) return { party: null, settings, balance: {}, totals: {}, lines: [] };
  const partyId = String(landlord._id);
  const components = await landlordComponents(partyId);
  const kinds = await sumEffects({ party: partyId, ledgers: ['landlord'], groupBy: ['opType', 'category', 'currency'] });
  const totals = { USD: {}, LBP: {} };
  kinds.forEach((row) => {
    const key = `${row.opType}:${componentOf(row.category)}`;
    totals[row.currency][key] = (totals[row.currency][key] || 0) + row.total;
  });
  const pick = (currency, key) => toMajor(totals[currency][key] || 0, currency);
  const balance = {};
  const summary = {};
  CURRENCIES.forEach((currency) => {
    const block = components[currency];
    balance[currency] = Object.fromEntries(Object.entries(block).map(([name, value]) => [name, toMajor(value, currency)]));
    balance[currency].owesUs = toMajor(Math.max(block.net, 0), currency);
    balance[currency].weOwe = toMajor(Math.max(-block.net, 0), currency);
    summary[currency] = {
      rentAccrued: -pick(currency, 'landlord_rent:rent'),
      rentPaid: pick(currency, 'landlord_take:rent') + pick(currency, 'landlord_offset:rent') + pick(currency, 'landlord_settle:rent'),
      electricityShare: pick(currency, 'electricity_bill:electricity'),
      electricityRepaid: -pick(currency, 'landlord_settle:electricity') - pick(currency, 'landlord_offset:electricity'),
      loansGiven: pick(currency, 'landlord_take:loan'),
      loansRepaid: -pick(currency, 'landlord_settle:loan') - pick(currency, 'landlord_offset:loan'),
      opening: pick(currency, 'opening_balance:opening'),
    };
  });

  const operations = await AccountingOperation.find({ status: 'active', 'effects.party': landlord._id, 'effects.ledger': 'landlord' })
    .sort({ date: 1, createdAt: 1 })
    .lean();
  const lines = [];
  operations.forEach((op) => {
    op.effects.filter((e) => e.ledger === 'landlord').forEach((e) => {
      lines.push({ opId: String(op._id), date: e.date || op.date, order: op.createdAt?.getTime?.() || 0, type: op.type, summary: op.summary, note: op.note, component: componentOf(e.category), currency: e.currency, signed: e.amount });
    });
  });
  lines.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
  const running = emptyMoney();
  const statement = lines.map((line) => {
    running[line.currency] += line.signed;
    return {
      opId: line.opId,
      date: line.date,
      type: line.type,
      summary: line.summary,
      note: line.note,
      component: line.component,
      currency: line.currency,
      amount: toMajor(line.signed, line.currency),
      balance: toMajor(running[line.currency], line.currency),
    };
  });
  return {
    party: { id: partyId, name: landlord.name },
    settings,
    balance,
    totals: summary,
    lines: statement.reverse(),
  };
};
