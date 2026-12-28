import { AccountingAuditLog, AccountingOperation, AccountingParty, AccountingSetting } from '../models/accountingModels.js';
import { CURRENCIES, emptyMoney, isCurrency, parseAmount, toMajor } from '../utils/money.js';
import { isValidMonth, monthOf, monthRange, monthsBetween, todayLocal } from '../utils/dates.js';
import { need, withLock } from '../utils/errors.js';
import {
  employeeFigures,
  employeePaidMap,
  majorByCurrency,
  partyBalanceKey,
  partyBalances,
  salaryForMonth,
  sumEffects,
  toObjectId,
} from './balanceService.js';

const LEDGER_OF = {
  wholesale: 'payable',
  supplier: 'payable',
  customer: 'receivable',
  landlord: 'landlord',
  owner: 'owner_withdrawn',
  employee: 'salary_paid',
};

const keyOf = (name) => name.trim().toLowerCase().replace(/\s+/g, ' ');

const DEFAULT_PARTIES = [
  { type: 'owner', name: 'أنس' },
  { type: 'owner', name: 'يوسف' },
  { type: 'landlord', name: 'المؤجّر' },
];

let seedPromise;
const seedDefaults = async () => {
  const seeded = await AccountingSetting.findOne({ key: 'seed_v1' });
  if (seeded) return;
  for (const party of DEFAULT_PARTIES) {
    await AccountingParty.updateOne(
      { type: party.type, nameKey: keyOf(party.name) },
      { $setOnInsert: { ...party, nameKey: keyOf(party.name) } },
      { upsert: true },
    );
  }
  await AccountingSetting.updateOne({ key: 'seed_v1' }, { $setOnInsert: { value: true } }, { upsert: true });
};

export const ensureSeedData = () => {
  if (!seedPromise) {
    seedPromise = seedDefaults().catch((error) => {
      seedPromise = null;
      throw error;
    });
  }
  return seedPromise;
};

export const resetSeedCache = () => { seedPromise = null; };

export const restoreDefaultParties = async () => {
  const defaults = DEFAULT_PARTIES.map((party) => ({ ...party, nameKey: keyOf(party.name) }));
  const removed = await AccountingParty.deleteMany({
    $nor: defaults.map(({ type, nameKey }) => ({ type, nameKey })),
  });
  for (const party of defaults) {
    await AccountingParty.updateOne(
      { type: party.type, nameKey: party.nameKey },
      { $set: { ...party, active: true, phone: '', notes: '' } },
      { upsert: true },
    );
  }
  return removed.deletedCount;
};

export const audit = async (user, action, entity, entityId, details = {}) => {
  await AccountingAuditLog.create({
    actorId: user._id,
    actorName: user.name || 'Administrator',
    action,
    entity,
    entityId: String(entityId || ''),
    details,
  });
};

const readSalary = (body, currency) => {
  const minor = parseAmount(body.monthlySalary, currency);
  need(minor !== null && minor > 0, 'اكتب الراتب الشهري');
  return minor;
};

export const createParty = (body, user) => withLock(async () => {
  const input = body && typeof body === 'object' ? body : {};
  need(['wholesale', 'supplier', 'customer', 'employee', 'owner', 'landlord'].includes(input.type), 'نوع الطرف غير صالح');
  const name = String(input.name || '').trim();
  need(name.length >= 2 && name.length <= 80, 'اكتب اسماً من حرفين على الأقل');
  const data = {
    type: input.type,
    name,
    nameKey: keyOf(name),
    phone: String(input.phone || '').trim().slice(0, 30),
    notes: String(input.notes || '').trim().slice(0, 300),
  };
  const existing = await AccountingParty.findOne({ type: data.type, nameKey: data.nameKey });
  need(!existing, 'يوجد طرف بنفس الاسم مسبقاً', 409);
  if (input.type === 'employee') {
    const currency = isCurrency(input.salaryCurrency) ? input.salaryCurrency : 'USD';
    const startMonth = isValidMonth(input.startMonth) ? input.startMonth : monthOf(todayLocal());
    data.salaryCurrency = currency;
    data.startMonth = startMonth;
    data.salaryHistory = [{ from: startMonth, amount: readSalary(input, currency) }];
  }
  const party = await AccountingParty.create(data);
  await audit(user, 'party.create', 'party', party._id, { type: party.type, name: party.name });
  return party;
});

export const updateParty = (id, body, user) => withLock(async () => {
  const input = body && typeof body === 'object' ? body : {};
  const party = await AccountingParty.findById(id);
  need(party, 'الطرف غير موجود', 404);
  if (input.name !== undefined) {
    const name = String(input.name).trim();
    need(name.length >= 2 && name.length <= 80, 'اكتب اسماً من حرفين على الأقل');
    const duplicate = await AccountingParty.findOne({ type: party.type, nameKey: keyOf(name), _id: { $ne: party._id } });
    need(!duplicate, 'يوجد طرف بنفس الاسم مسبقاً', 409);
    party.name = name;
    party.nameKey = keyOf(name);
  }
  if (input.phone !== undefined) party.phone = String(input.phone).trim().slice(0, 30);
  if (input.notes !== undefined) party.notes = String(input.notes).trim().slice(0, 300);
  if (input.monthlySalary !== undefined && party.type === 'employee') {
    const salary = readSalary(input, party.salaryCurrency || 'USD');
    const month = monthOf(todayLocal());
    const history = party.salaryHistory.filter((entry) => entry.from !== month);
    if (salaryForMonth({ salaryHistory: history }, month) !== salary) history.push({ from: month, amount: salary });
    party.salaryHistory = history.sort((a, b) => a.from.localeCompare(b.from));
  }
  if (input.active !== undefined) {
    const active = Boolean(input.active);
    if (!active && LEDGER_OF[party.type] !== 'owner_withdrawn' && party.type !== 'employee') {
      const balances = await partyBalances([party._id]);
      const open = CURRENCIES.some((currency) => (balances.get(partyBalanceKey(LEDGER_OF[party.type], String(party._id), currency)) || 0) !== 0);
      need(!open, 'لا يمكن إيقاف طرف لديه رصيد غير مسدّد');
    }
    party.active = active;
  }
  await party.save();
  await audit(user, 'party.update', 'party', party._id, { name: party.name });
  return party;
});

const usageMap = async () => {
  const rows = await AccountingOperation.aggregate([
    { $match: { status: 'active', party: { $ne: null } } },
    { $group: { _id: '$party', lastDate: { $max: '$date' }, uses: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row]));
};

const presentParty = (party, ctx) => {
  const id = String(party._id);
  const result = {
    id,
    type: party.type,
    name: party.name,
    phone: party.phone,
    notes: party.notes,
    active: party.active,
    lastDate: ctx.usage.get(id)?.lastDate || null,
    uses: ctx.usage.get(id)?.uses || 0,
    balance: emptyMoney(),
  };
  const ledger = LEDGER_OF[party.type];
  if (party.type === 'employee') {
    const figures = employeeFigures(party, ctx.paid.get(id) || { total: 0, byMonth: {} }, ctx.month);
    result.salary = figures;
    result.currency = figures.currency;
    result.startMonth = party.startMonth;
    result.balance[figures.currency] = figures.remaining;
  } else if (party.type === 'owner') {
    CURRENCIES.forEach((currency) => {
      result.balance[currency] = toMajor(ctx.balances.get(partyBalanceKey(ledger, id, currency)) || 0, currency);
    });
    result.withdrawnThisMonth = majorByCurrency(ctx.monthWithdrawn.get(id) || emptyMoney());
  } else {
    CURRENCIES.forEach((currency) => {
      result.balance[currency] = toMajor(ctx.balances.get(partyBalanceKey(ledger, id, currency)) || 0, currency);
    });
  }
  return result;
};

export const listParties = async ({ types, includeInactive } = {}) => {
  const filter = {};
  if (types?.length) filter.type = { $in: types };
  if (!includeInactive) filter.active = true;
  const parties = await AccountingParty.find(filter).sort({ name: 1 }).lean();
  const ids = parties.map((party) => String(party._id));
  const month = monthOf(todayLocal());
  const [balances, paid, usage, monthRows] = await Promise.all([
    partyBalances(ids),
    employeePaidMap(parties.filter((party) => party.type === 'employee').map((party) => String(party._id))),
    usageMap(),
    sumEffects({ ledgers: ['owner_withdrawn'], dateFrom: monthRange(month).from, groupBy: ['party', 'currency'] }),
  ]);
  const monthWithdrawn = new Map();
  monthRows.forEach((row) => {
    const entry = monthWithdrawn.get(String(row.party)) || emptyMoney();
    entry[row.currency] += row.total;
    monthWithdrawn.set(String(row.party), entry);
  });
  return parties.map((party) => presentParty(party, { balances, paid, usage, month, monthWithdrawn }));
};

export const partyStatement = async (id) => {
  const party = await AccountingParty.findById(id).lean();
  need(party, 'الطرف غير موجود', 404);
  const ledger = LEDGER_OF[party.type];
  const partyId = String(party._id);
  const operations = await AccountingOperation.find({ status: 'active', 'effects.party': toObjectId(partyId) })
    .sort({ date: 1, createdAt: 1 })
    .lean();
  let lines = [];
  operations.forEach((op) => {
    op.effects
      .filter((e) => String(e.party) === partyId && e.ledger === ledger)
      .forEach((e) => {
        lines.push({
          opId: String(op._id),
          date: e.date || op.date,
          order: op.createdAt?.getTime?.() || 0,
          type: op.type,
          summary: op.summary,
          note: op.note,
          currency: e.currency,
          signed: party.type === 'employee' ? -e.amount : e.amount,
        });
      });
  });
  if (party.type === 'employee') {
    const currency = party.salaryCurrency || 'USD';
    const current = monthOf(todayLocal());
    const months = party.startMonth <= current ? monthsBetween(party.startMonth, current) : [];
    months.forEach((month) => {
      lines.push({
        opId: null,
        date: `${month}-01`,
        order: -1,
        type: 'salary_accrual',
        summary: `راتب شهر ${month}`,
        note: '',
        currency,
        signed: salaryForMonth(party, month),
      });
    });
  }
  lines = lines.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
  const running = emptyMoney();
  const statement = lines.map((line) => {
    running[line.currency] += line.signed;
    return {
      opId: line.opId,
      date: line.date,
      type: line.type,
      summary: line.summary,
      note: line.note,
      currency: line.currency,
      amount: toMajor(line.signed, line.currency),
      balance: toMajor(running[line.currency], line.currency),
    };
  });
  return {
    party: { id: partyId, type: party.type, name: party.name, phone: party.phone, notes: party.notes, active: party.active },
    balance: majorByCurrency(running),
    lines: statement.reverse(),
  };
};
