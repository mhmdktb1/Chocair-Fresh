import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useOperationDraft } from '../hooks/useOperationDraft';
import { useAccountingData } from '../hooks/useAccountingData';
import { CURRENCY_LABEL, formatMoney, todayLocal } from '../utils/format';
import { AmountField, DateField, Field, NoteField } from './fields';
import FormShell from './FormShell';
import { MoneyPair } from './ui';

const CURRENCIES = ['USD', 'LBP'];

function BreakdownRow({ label, children, strong, sign }) {
  return (
    <div className={`ac-break-row ${strong ? 'is-strong' : ''}`}>
      <span>{sign ? <b>{sign}</b> : null} {label}</span>
      <span>{children}</span>
    </div>
  );
}

function ClosingBreakdown({ closing }) {
  if (!closing) return null;
  return CURRENCIES.filter((currency) => {
    const row = closing[currency];
    return row && (row.counted || row.float || row.payouts || row.newDebts || row.sales);
  }).map((currency) => {
    const row = closing[currency];
    return (
      <section key={currency} className="ac-preview ac-closing-break">
        <h3>حساب مبيعات اليوم ({CURRENCY_LABEL[currency]})</h3>
        <BreakdownRow label="المعدود في الصندوق">{formatMoney(row.counted, currency)}</BreakdownRow>
        <BreakdownRow label="العهدة الثابتة (تبقى في الصندوق)" sign="−">{formatMoney(row.float, currency)}</BreakdownRow>
        <BreakdownRow label="تحصيل اليوم (يُحوَّل إلى الخزنة)" sign="=" strong>{formatMoney(row.collection, currency)}</BreakdownRow>
        <BreakdownRow label="مدفوع من الصندوق اليومي" sign="+">{formatMoney(row.payouts, currency)}</BreakdownRow>
        <BreakdownRow label="ديون زبائن جديدة" sign="+">{formatMoney(row.newDebts, currency)}</BreakdownRow>
        <BreakdownRow label="مبيعات اليوم" sign="=" strong>{formatMoney(row.sales, currency)}</BreakdownRow>
      </section>
    );
  });
}

export function ClosingForm({ initial, editId }) {
  const [search] = useSearchParams();
  const [date, setDate] = useState(initial?.date || search.get('date') || todayLocal());
  const [counted, setCounted] = useState({ USD: initial?.counted?.USD ?? '', LBP: initial?.counted?.LBP ?? '' });
  const [note, setNote] = useState(initial?.note || '');
  const day = useAccountingData('/operations', { from: date, to: date, status: 'active', limit: 200 });
  const items = (day.data?.operations || []).filter((op) => op.effects.some((e) => ['register_out', 'credit_sales'].includes(e.ledger)));
  const ready = String(counted.USD) !== '' || String(counted.LBP) !== '';
  const data = { date, note, counted: { USD: counted.USD, LBP: counted.LBP } };
  const draft = useOperationDraft({ type: 'daily_closing', data, ready, editId });
  const closing = draft.preview.operation?.payload?.closing;

  return (
    <FormShell type="daily_closing" editId={editId} preview={draft.preview} error={draft.error} saving={draft.saving} canSave={ready && draft.preview.ok !== false} onSave={draft.save} result={draft.result}>
      <DateField value={date} onChange={setDate} />
      <Field label="ما سُجّل في هذا اليوم" hint="هذه المبالغ تُضاف تلقائياً إلى مبيعات اليوم">
        {items.length ? (
          <ul className="ac-day-items">
            {items.map((op) => (
              <li key={op.id}>
                <span>{op.summary}</span>
                <MoneyPair money={op.effects.filter((e) => ['register_out', 'credit_sales'].includes(e.ledger)).reduce((sum, e) => ({ ...sum, [e.currency]: sum[e.currency] + e.amount }), { USD: 0, LBP: 0 })} />
              </li>
            ))}
          </ul>
        ) : <p className="ac-hint">لا مدفوعات من الصندوق ولا ديون جديدة في هذا اليوم.</p>}
      </Field>
      <AmountField label="المبلغ المعدود في الصندوق (دولار)" currency="USD" value={counted.USD} onChange={(USD) => setCounted((current) => ({ ...current, USD }))} quick={false} autoFocus />
      <AmountField label="المبلغ المعدود في الصندوق (ليرة) — إن وُجد" currency="LBP" value={counted.LBP} onChange={(LBP) => setCounted((current) => ({ ...current, LBP }))} quick={false} />
      <NoteField value={note} onChange={setNote} />
      <ClosingBreakdown closing={closing} />
    </FormShell>
  );
}

function SnapshotTable({ snapshot }) {
  if (!snapshot) return null;
  return CURRENCIES.filter((currency) => Object.values(snapshot[currency] || {}).some(Boolean)).map((currency) => {
    const row = snapshot[currency];
    return (
      <section key={currency} className="ac-preview">
        <h3>رأس المال الدفتري ({CURRENCY_LABEL[currency]})</h3>
        <BreakdownRow label="الخزنة">{formatMoney(row.treasury, currency)}</BreakdownRow>
        <BreakdownRow label="ديون الزبائن" sign="+">{formatMoney(row.receivables, currency)}</BreakdownRow>
        <BreakdownRow label="المستحق على المؤجّر" sign="+">{formatMoney(row.landlord, currency)}</BreakdownRow>
        <BreakdownRow label="قيمة المخزون" sign="+">{formatMoney(row.inventory, currency)}</BreakdownRow>
        <BreakdownRow label="ديون الموردين" sign="−">{formatMoney(row.payables, currency)}</BreakdownRow>
        <BreakdownRow label="رأس المال" sign="=" strong>{formatMoney(row.capital, currency)}</BreakdownRow>
      </section>
    );
  });
}

export function StocktakeForm({ initial, editId }) {
  const overview = useAccountingData('/overview');
  const [date, setDate] = useState(initial?.date || todayLocal());
  const [inventory, setInventory] = useState({ USD: initial?.inventory?.USD ?? '', LBP: initial?.inventory?.LBP ?? '' });
  const [counted, setCounted] = useState({ USD: initial?.countedTreasury?.USD ?? '', LBP: initial?.countedTreasury?.LBP ?? '' });
  const [note, setNote] = useState(initial?.note || '');
  const ready = String(inventory.USD) !== '' || String(inventory.LBP) !== '';
  const data = { date, note, inventory, countedTreasury: counted };
  const draft = useOperationDraft({ type: 'stocktake', data, ready, editId });
  const treasury = overview.data?.treasury;

  return (
    <FormShell type="stocktake" editId={editId} preview={draft.preview} error={draft.error} saving={draft.saving} canSave={ready} onSave={draft.save} result={draft.result}>
      <DateField value={date} onChange={setDate} />
      <AmountField label="قيمة المخزون الحالية (دولار)" currency="USD" value={inventory.USD} onChange={(USD) => setInventory((current) => ({ ...current, USD }))} quick={false} autoFocus />
      <AmountField label="قيمة المخزون (ليرة) — إن وُجد" currency="LBP" value={inventory.LBP} onChange={(LBP) => setInventory((current) => ({ ...current, LBP }))} quick={false} />
      <Field label="عدّ الخزنة (اختياري)" hint={treasury ? `حسب الدفاتر: ${formatMoney(treasury.USD, 'USD')} و ${formatMoney(treasury.LBP, 'LBP')}. إن اختلف المعدود يُسجَّل الفرق كتسوية جرد واضحة.` : ''}>
        <AmountField label="المعدود في الخزنة (دولار)" currency="USD" value={counted.USD} onChange={(USD) => setCounted((current) => ({ ...current, USD }))} quick={false} />
        <AmountField label="المعدود في الخزنة (ليرة)" currency="LBP" value={counted.LBP} onChange={(LBP) => setCounted((current) => ({ ...current, LBP }))} quick={false} />
      </Field>
      <NoteField value={note} onChange={setNote} />
      <SnapshotTable snapshot={draft.preview.operation?.payload?.snapshot} />
    </FormShell>
  );
}
