import { AccountingOperation, AccountingParty } from '../models/accountingModels.js';
import { CURRENCIES, formatMinor } from '../utils/money.js';
import { todayLocal } from '../utils/dates.js';
import { fail, need, withLock } from '../utils/errors.js';
import { buildOperation } from './operationBuilders.js';
import { partyBalanceKey, partyBalances, landlordComponents, toObjectId, treasuryMinor } from './balanceService.js';
import { presentOperation } from './presenters.js';
import { audit } from './partyService.js';
import { COMPONENT_LABEL, componentOf } from '../utils/landlord.js';

const DEBT_LEDGERS = ['payable', 'receivable'];
const DEBT_LABEL = { payable: 'الدين المستحق للمورّد', receivable: 'دين الزبون' };
const REGISTER_LEDGERS = ['register_out', 'register_in', 'credit_sales'];

const plain = (effects) => effects.map((e) => (e.toObject ? e.toObject() : e));
const context = (excludeOpId = null) => ({ today: todayLocal(), excludeOpId });
const notSelf = (excludeOpId) => (excludeOpId ? { _id: { $ne: excludeOpId } } : {});

// A closed day is frozen: its sales were computed from the register payouts and new debts it contained.
const assertDayOpen = async (effects, excludeOpId) => {
  const registerDates = new Set(effects.filter((e) => REGISTER_LEDGERS.includes(e.ledger)).map((e) => e.date));
  for (const date of registerDates) {
    const closing = await AccountingOperation.findOne({ type: 'daily_closing', status: 'active', date, ...notSelf(excludeOpId) }).select('_id');
    need(!closing, `يوم ${date} مقفل. ألغِ إقفال هذا اليوم أولاً، ثم عدّل وأعد الإقفال.`, 409);
  }
  const floatDates = effects.filter((e) => e.ledger === 'register_float').map((e) => e.date).sort();
  if (floatDates.length) {
    const closing = await AccountingOperation.findOne({
      type: 'daily_closing', status: 'active', date: { $gte: floatDates[0] }, ...notSelf(excludeOpId),
    }).select('date');
    need(!closing, `لا يمكن تغيير العهدة قبل إقفال موجود (${closing?.date}). غيّرها قبل إقفال اليوم أو سجّلها بتاريخ لاحق.`, 409);
  }
};

const assertClosingUnique = async (built, excludeOpId) => {
  if (built.type !== 'daily_closing') return;
  const existing = await AccountingOperation.findOne({
    type: 'daily_closing', status: 'active', date: built.date, ...notSelf(excludeOpId),
  }).select('_id');
  need(!existing, `تم إقفال يوم ${built.date} مسبقاً. عدّل الإقفال الحالي أو ألغِه أولاً.`, 409);
};

// Customer / supplier / landlord balances may never go below zero after any create, edit or cancel.
const assertBalancesHold = async ({ effects, previousEffects = [], excludeOpId }) => {
  const debt = (list) => list.filter((e) => DEBT_LEDGERS.includes(e.ledger) && e.party);
  const touched = [...debt(effects), ...debt(previousEffects)];
  if (!touched.length) return;
  const partyIds = [...new Set(touched.map((e) => String(e.party)))];
  const totals = await partyBalances(partyIds, excludeOpId);
  debt(effects).forEach((e) => {
    const key = partyBalanceKey(e.ledger, String(e.party), e.currency);
    totals.set(key, (totals.get(key) || 0) + e.amount);
  });
  const keys = new Set(touched.map((e) => partyBalanceKey(e.ledger, String(e.party), e.currency)));
  const names = new Map((await AccountingParty.find({ _id: { $in: partyIds } }).select('name').lean()).map((p) => [String(p._id), p.name]));
  for (const key of keys) {
    const total = totals.get(key) || 0;
    if (total < 0) {
      const [ledger, partyId, currency] = key.split('|');
      fail(`لا يمكن تنفيذ ذلك: رصيد «${names.get(partyId) || ''}» (${DEBT_LABEL[ledger]}) سيصبح سالباً (${formatMinor(total, currency)}). عدّل أو ألغِ الدفعات المرتبطة أولاً.`, 409);
    }
  }
};

// The landlord balance is signed, but what he owes us as loans / electricity can never go below zero.
const assertLandlordHolds = async ({ effects, previousEffects = [], excludeOpId }) => {
  const isLandlord = (e) => e.ledger === 'landlord' && e.party;
  const touched = [...effects, ...previousEffects].filter(isLandlord);
  if (!touched.length) return;
  for (const partyId of new Set(touched.map((e) => String(e.party)))) {
    const components = await landlordComponents(partyId, { excludeOpId });
    effects.filter((e) => isLandlord(e) && String(e.party) === partyId).forEach((e) => {
      components[e.currency][componentOf(e.category)] += e.amount;
    });
    for (const currency of CURRENCIES) {
      for (const component of ['loan', 'electricity']) {
        const value = components[currency][component];
        if (value < 0) {
          fail(`لا يمكن تنفيذ ذلك: رصيد «${COMPONENT_LABEL[component]}» للمؤجّر سيصبح سالباً (${formatMinor(value, currency)}). عدّل أو ألغِ السداد المرتبط أولاً.`, 409);
        }
      }
    }
  }
};

const warningsAfter = async () => {
  const treasury = await treasuryMinor();
  return CURRENCIES.filter((currency) => treasury[currency] < 0).map((currency) => (
    `رصيد الخزنة بـ${currency === 'USD' ? 'الدولار' : 'الليرة'} أصبح سالباً (${formatMinor(treasury[currency], currency)}). تأكد من تسجيل الإيداعات أو الرصيد الافتتاحي.`
  ));
};

const namesFor = async (operations) => {
  const ids = new Set();
  operations.forEach((op) => op.effects.forEach((e) => e.party && ids.add(String(e.party))));
  if (!ids.size) return new Map();
  const parties = await AccountingParty.find({ _id: { $in: [...ids] } }).select('name').lean();
  return new Map(parties.map((party) => [String(party._id), party.name]));
};

const present = async (operations, options) => {
  const names = await namesFor(operations);
  return operations.map((op) => presentOperation(op, names, options));
};

const validate = async (built, { excludeOpId, previousEffects = [] } = {}) => {
  await assertDayOpen([...built.effects, ...previousEffects], excludeOpId);
  await assertClosingUnique(built, excludeOpId);
  await assertBalancesHold({ effects: built.effects, previousEffects, excludeOpId });
  await assertLandlordHolds({ effects: built.effects, previousEffects, excludeOpId });
};

const toDocument = (built) => ({
  type: built.type,
  date: built.date,
  summary: built.summary,
  note: built.note,
  party: built.party,
  partyName: built.partyName,
  currency: built.currency,
  amount: built.amount,
  payload: built.payload,
  effects: built.effects,
});

export const previewOperation = async (type, body, editingId) => {
  const excludeOpId = editingId ? toObjectId(editingId) : null;
  try {
    const built = await buildOperation(type, body, context(excludeOpId));
    const previous = excludeOpId ? plain((await AccountingOperation.findById(excludeOpId))?.effects || []) : [];
    await validate(built, { excludeOpId, previousEffects: previous });
    const [view] = await present([{ ...toDocument(built), _id: 'preview', status: 'active', revisions: [] }]);
    return { ok: true, operation: view };
  } catch (error) {
    if (error.status && error.status < 500) return { ok: false, error: error.message };
    throw error;
  }
};

export const createOperation = (type, body, user, clientId) => withLock(async () => {
  if (clientId) {
    const existing = await AccountingOperation.findOne({ clientId: String(clientId) });
    if (existing) {
      const [view] = await present([existing]);
      return { operation: view, warnings: await warningsAfter(), duplicate: true };
    }
  }
  const built = await buildOperation(type, body, context());
  await validate(built);
  const doc = await AccountingOperation.create({
    ...toDocument(built),
    clientId: clientId ? String(clientId) : undefined,
    createdBy: user._id,
    createdByName: user.name || '',
  });
  await audit(user, 'operation.create', 'operation', doc._id, { type, summary: built.summary });
  const [view] = await present([doc]);
  return { operation: view, warnings: await warningsAfter() };
});

export const correctOperation = (id, body, user) => withLock(async () => {
  const op = await AccountingOperation.findById(toObjectId(id));
  need(op, 'العملية غير موجودة', 404);
  need(op.status === 'active', 'لا يمكن تعديل عملية ملغاة', 409);
  const built = await buildOperation(op.type, body, context(op._id));
  const previousEffects = plain(op.effects);
  await validate(built, { excludeOpId: op._id, previousEffects });
  op.revisions.push({
    at: new Date(),
    by: user._id,
    byName: user.name || '',
    date: op.date,
    summary: op.summary,
    note: op.note,
    payload: op.payload,
    effects: previousEffects,
  });
  Object.assign(op, toDocument(built));
  op.markModified('payload');
  await op.save();
  await audit(user, 'operation.correct', 'operation', op._id, { type: op.type, summary: built.summary });
  const [view] = await present([op], { detail: true });
  return { operation: view, warnings: await warningsAfter() };
});

export const voidOperation = (id, reason, user) => withLock(async () => {
  const op = await AccountingOperation.findById(toObjectId(id));
  need(op, 'العملية غير موجودة', 404);
  need(op.status === 'active', 'العملية ملغاة مسبقاً', 409);
  const previousEffects = plain(op.effects);
  await assertDayOpen(previousEffects, op._id);
  await assertBalancesHold({ effects: [], previousEffects, excludeOpId: op._id });
  await assertLandlordHolds({ effects: [], previousEffects, excludeOpId: op._id });
  op.status = 'voided';
  op.voidedAt = new Date();
  op.voidedBy = user._id;
  op.voidReason = String(reason || '').trim().slice(0, 200);
  await op.save();
  await audit(user, 'operation.void', 'operation', op._id, { type: op.type, summary: op.summary, reason: op.voidReason });
  const [view] = await present([op]);
  return { operation: view, warnings: await warningsAfter() };
});

export const getOperation = async (id) => {
  const op = await AccountingOperation.findById(toObjectId(id));
  need(op, 'العملية غير موجودة', 404);
  const [view] = await present([op], { detail: true });
  return view;
};

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SORTS = {
  date_desc: { date: -1, createdAt: -1 },
  date_asc: { date: 1, createdAt: 1 },
  amount_desc: { amount: -1, date: -1 },
  amount_asc: { amount: 1, date: -1 },
};

export const listOperations = async (query = {}) => {
  const filter = {};
  if (query.status === 'active' || query.status === 'voided') filter.status = query.status;
  if (query.type) filter.type = { $in: String(query.type).split(',') };
  if (query.partyId) filter.party = toObjectId(query.partyId);
  if (query.source === 'register' || query.source === 'treasury') filter['payload.source'] = query.source;
  const range = (query.from || query.to)
    ? { ...(query.from ? { $gte: query.from } : {}), ...(query.to ? { $lte: query.to } : {}) }
    : null;
  // Ledger / category filters follow the effect dates, so a report figure and its transactions always match.
  if (query.ledger || query.category) {
    filter.effects = {
      $elemMatch: {
        ...(query.ledger ? { ledger: { $in: String(query.ledger).split(',') } } : {}),
        ...(query.category ? { category: String(query.category) } : {}),
        ...(range ? { date: range } : {}),
      },
    };
  } else if (range) {
    filter.date = range;
  }
  if (query.q && String(query.q).trim()) {
    const pattern = new RegExp(escapeRegex(String(query.q).trim().slice(0, 60)), 'i');
    filter.$or = [{ summary: pattern }, { note: pattern }, { partyName: pattern }];
  }
  const limit = Math.min(Math.max(Number(query.limit) || 60, 1), 300);
  const skip = Math.max(Number(query.skip) || 0, 0);
  const [operations, total] = await Promise.all([
    AccountingOperation.find(filter).sort(SORTS[query.sort] || SORTS.date_desc).skip(skip).limit(limit),
    AccountingOperation.countDocuments(filter),
  ]);
  return { total, operations: await present(operations) };
};

export { present as presentOperations, warningsAfter as treasuryWarnings };
