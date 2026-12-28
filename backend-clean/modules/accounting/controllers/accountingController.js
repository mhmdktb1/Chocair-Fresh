import { addDays, isValidDate, monthOf, monthRange, todayLocal } from '../utils/dates.js';
import { need } from '../utils/errors.js';
import {
  correctOperation,
  createOperation,
  getOperation,
  listOperations,
  previewOperation,
  voidOperation,
} from '../services/operationService.js';
import { createParty, listParties, partyStatement, updateParty, audit } from '../services/partyService.js';
import { getCapital, getOverview, getReport, getTreasury } from '../services/reportService.js';
import { getAnalytics } from '../services/analyticsService.js';
import { getLandlordAccount, saveLandlordSettings } from '../services/landlordService.js';
import { getSummary } from '../services/summaryService.js';
import { resetAccounting } from '../services/resetService.js';

const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

export const overview = async (req, res) => res.json(await getOverview());

export const parties = {
  list: async (req, res) => {
    const types = req.query.type ? String(req.query.type).split(',') : undefined;
    res.json(await listParties({ types, includeInactive: req.query.includeInactive === 'true' }));
  },
  create: async (req, res) => {
    const party = await createParty(body(req), req.user);
    const [created] = (await listParties({ includeInactive: true })).filter((item) => item.id === String(party._id));
    res.status(201).json(created);
  },
  update: async (req, res) => {
    const party = await updateParty(req.params.id, body(req), req.user);
    const [updated] = (await listParties({ includeInactive: true })).filter((item) => item.id === String(party._id));
    res.json(updated);
  },
  statement: async (req, res) => res.json(await partyStatement(req.params.id)),
};

export const operations = {
  list: async (req, res) => res.json(await listOperations(req.query)),
  get: async (req, res) => res.json(await getOperation(req.params.id)),
  preview: async (req, res) => {
    const { type, data, editingId } = body(req);
    res.json(await previewOperation(type, data, editingId));
  },
  create: async (req, res) => {
    const { type, data, clientId } = body(req);
    const result = await createOperation(type, data, req.user, clientId);
    res.status(result.duplicate ? 200 : 201).json(result);
  },
  correct: async (req, res) => {
    res.json(await correctOperation(req.params.id, body(req).data, req.user));
  },
  void: async (req, res) => {
    res.json(await voidOperation(req.params.id, body(req).reason, req.user));
  },
};

export const treasury = async (req, res) => res.json(await getTreasury({ limit: req.query.limit }));

export const capital = async (req, res) => res.json(await getCapital());

export const analytics = async (req, res) => {
  const { from, to, group, compare } = req.query;
  res.json(await getAnalytics({ from, to, group, compare: compare === '1' || compare === 'true' }));
};

export const summary = async (req, res) => res.json(await getSummary({
  section: req.params.section, from: req.query.from, to: req.query.to,
}));

export const reset = async (req, res) => res.json(await resetAccounting(body(req).confirmation, req.user));

export const landlord = {
  account: async (req, res) => res.json(await getLandlordAccount()),
  settings: async (req, res) => {
    await saveLandlordSettings(body(req), req.user, audit);
    res.json(await getLandlordAccount());
  },
};

export const reports = async (req, res) => {
  const today = todayLocal();
  const defaults = monthRange(monthOf(today));
  const from = req.query.from || defaults.from;
  const to = req.query.to || defaults.to;
  need(isValidDate(from) && isValidDate(to), 'التاريخ غير صالح');
  need(addDays(from, 800) >= to, 'الفترة طويلة جداً');
  res.json(await getReport({ from, to }));
};
