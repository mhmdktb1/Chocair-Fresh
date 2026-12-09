import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useOperationDraft } from '../hooks/useOperationDraft';
import { useAccountingData } from '../hooks/useAccountingData';
import { formatMoney, todayLocal } from '../utils/format';
import { EXPENSE_CATEGORIES, OPERATIONS } from '../utils/operationTypes';
import {
  AmountField,
  CurrencyField,
  DateField,
  Field,
  NoteField,
  PartyPicker,
  SourceField,
} from './fields';
import FormShell from './FormShell';
import { Chip, Segmented } from './ui';

const FIELDS = {
  purchase: ['party', 'currency', 'total', 'payment', 'date', 'note'],
  supplier_payment: ['party', 'currency', 'amount', 'source', 'date', 'note'],
  customer_debt: ['party', 'currency', 'amount', 'date', 'note'],
  customer_payment: ['party', 'currency', 'amount', 'date', 'note'],
  expense: ['category', 'currency', 'amount', 'source', 'date', 'note'],
  employee_payment: ['party', 'amount', 'source', 'date', 'note'],
  owner_withdrawal: ['party', 'currency', 'amount', 'source', 'date', 'note'],
  landlord_take: ['party', 'currency', 'amount', 'source', 'date', 'note'],
  landlord_settle: ['party', 'currency', 'amount', 'date', 'note'],
  treasury_other: ['direction', 'currency', 'amount', 'reason', 'date'],
  opening_balance: ['kind', 'party', 'currency', 'amount', 'date'],
  register_float: ['float', 'date'],
};
const PAYMENT_TYPES = ['supplier_payment', 'customer_payment', 'landlord_settle'];

const positive = (value) => Number(value) > 0;

function FloatFields({ form, set }) {
  const { data } = useAccountingData('/overview');
  return (
    <>
      <p className="ac-hint">
        العهدة هي النقد الثابت الذي يبقى في الصندوق كل يوم، وعند الإقفال يُحوَّل إلى الخزنة ما يزيد عنها فقط.
        العهدة الحالية: {formatMoney(data?.float?.USD || 0, 'USD')} و {formatMoney(data?.float?.LBP || 0, 'LBP')}
      </p>
      <AmountField label="العهدة الجديدة بالدولار (اتركها فارغة إن لم تتغير)" currency="USD" value={form.floatUSD} onChange={(floatUSD) => set({ floatUSD })} quick={false} />
      <AmountField label="العهدة الجديدة بالليرة (اتركها فارغة إن لم تتغير)" currency="LBP" value={form.floatLBP} onChange={(floatLBP) => set({ floatLBP })} quick={false} />
      <Field label="مصدر الفرق">
        <Segmented
          value={form.adjustTreasury}
          onChange={(adjustTreasury) => set({ adjustTreasury })}
          options={[{ value: true, label: 'من/إلى الخزنة' }, { value: false, label: 'موجودة أصلاً في الصندوق' }]}
        />
      </Field>
    </>
  );
}

export default function GenericForm({ type, initial, editId, parties, onPartyCreated }) {
  const [search] = useSearchParams();
  const fields = FIELDS[type];
  const meta = OPERATIONS[type];
  const [form, setForm] = useState(() => {
    const landlords = parties.filter((party) => party.type === 'landlord' && party.active);
    return {
      date: todayLocal(),
      note: '',
      currency: localStorage.getItem('acct:currency') || 'USD',
      source: localStorage.getItem('acct:source') || 'register',
      partyId: search.get('party') || (type.startsWith('landlord') && landlords.length === 1 ? landlords[0].id : ''),
      amount: search.get('amount') || '',
      total: '',
      payment: 'credit',
      paidNow: '',
      category: '',
      direction: 'out',
      kind: 'treasury',
      floatUSD: '',
      floatLBP: '',
      adjustTreasury: true,
      reason: '',
      ...(search.get('currency') ? { currency: search.get('currency') } : {}),
      ...initial,
    };
  });

  const set = (patch) => {
    if (patch.currency) localStorage.setItem('acct:currency', patch.currency);
    if (patch.source) localStorage.setItem('acct:source', patch.source);
    setForm((current) => ({ ...current, ...patch }));
  };

  const party = parties.find((item) => item.id === form.partyId);
  const currency = type === 'employee_payment' ? (party?.currency || 'USD') : form.currency;
  const needsParty = fields.includes('party') && (type !== 'opening_balance' || form.kind === 'party');
  const showSource = fields.includes('source') || (type === 'purchase' && form.payment !== 'credit');
  const owed = PAYMENT_TYPES.includes(type) ? party?.balance?.[currency] : (type === 'employee_payment' ? party?.salary?.remaining : 0);

  const choose = (partyId) => {
    const chosen = parties.find((item) => item.id === partyId);
    const patch = { partyId };
    if (PAYMENT_TYPES.includes(type) && chosen) {
      const open = ['USD', 'LBP'].filter((code) => chosen.balance?.[code] > 0);
      if (open.length === 1) patch.currency = open[0];
    }
    set(patch);
  };

  const paidNow = form.payment === 'cash' ? form.total : form.payment === 'partial' ? form.paidNow : '0';
  const data = { date: form.date, note: form.note };
  if (needsParty) data.partyId = form.partyId;
  if (fields.includes('currency')) data.currency = form.currency;
  if (fields.includes('amount')) data.amount = form.amount;
  if (type === 'purchase') {
    data.total = form.total;
    data.paidNow = paidNow;
  }
  if (showSource && !(type === 'purchase' && !positive(paidNow))) data.source = form.source;
  if (type === 'expense') data.category = form.category;
  if (type === 'treasury_other') {
    data.direction = form.direction;
    data.note = form.reason;
  }
  if (type === 'opening_balance') data.kind = form.kind;
  if (type === 'register_float') {
    data.target = { USD: form.floatUSD, LBP: form.floatLBP };
    data.adjustTreasury = form.adjustTreasury;
  }

  const ready = (!needsParty || Boolean(form.partyId))
    && (!fields.includes('amount') || positive(form.amount))
    && (type !== 'purchase' || (positive(form.total) && (form.payment !== 'partial' || positive(form.paidNow))))
    && (type !== 'expense' || form.category.trim().length > 0)
    && (type !== 'treasury_other' || form.reason.trim().length >= 3)
    && (type !== 'register_float' || form.floatUSD !== '' || form.floatLBP !== '');

  const draft = useOperationDraft({ type, data, ready, editId });

  return (
    <FormShell
      type={type}
      editId={editId}
      preview={draft.preview}
      error={draft.error}
      saving={draft.saving}
      canSave={ready}
      onSave={draft.save}
      result={draft.result}
    >
      {fields.includes('direction') && (
        <Field label="نوع الحركة">
          <Segmented value={form.direction} onChange={(direction) => set({ direction })} options={[{ value: 'in', label: 'إيداع في الخزنة' }, { value: 'out', label: 'سحب من الخزنة' }]} />
        </Field>
      )}
      {fields.includes('kind') && (
        <Field label="ما نوع الرصيد؟">
          <Segmented value={form.kind} onChange={(kind) => set({ kind })} options={[{ value: 'treasury', label: 'رصيد الخزنة' }, { value: 'party', label: 'دين مورد / زبون / مؤجّر' }]} />
        </Field>
      )}
      {needsParty && (
        <PartyPicker
          parties={parties}
          types={meta.parties}
          value={form.partyId}
          onChange={choose}
          onCreated={onPartyCreated}
          label={type === 'owner_withdrawal' ? 'من المالك؟' : type === 'employee_payment' ? 'الموظف' : 'اختر الطرف'}
          canCreate={type !== 'owner_withdrawal'}
        />
      )}
      {type === 'employee_payment' && party?.salary && (
        <p className="ac-hint">
          الراتب الشهري {formatMoney(party.salary.monthlySalary, party.currency)} — المتبقي هذا الشهر: {formatMoney(party.salary.remainingThisMonth, party.currency)} — الرصيد الكلي المتبقي: {formatMoney(party.salary.remaining, party.currency)}
        </p>
      )}
      {type === 'expense' && (
        <Field label="نوع المصروف">
          <div className="ac-quick">
            {EXPENSE_CATEGORIES.map((category) => <Chip key={category} active={form.category === category} onClick={() => set({ category })}>{category}</Chip>)}
          </div>
          <input className="ac-text" value={form.category} maxLength={40} onChange={(event) => set({ category: event.target.value })} placeholder="أو اكتب نوعاً آخر" />
        </Field>
      )}
      {fields.includes('currency') && <CurrencyField value={form.currency} onChange={(value) => set({ currency: value })} />}
      {type === 'purchase' && (
        <>
          <AmountField label="قيمة الفاتورة" currency={currency} value={form.total} onChange={(total) => set({ total })} autoFocus />
          <Field label="حالة الدفع">
            <Segmented
              value={form.payment}
              onChange={(payment) => set({ payment })}
              options={[{ value: 'credit', label: 'دين (لم يُدفع)' }, { value: 'cash', label: 'مدفوعة كاملة' }, { value: 'partial', label: 'دفع جزء' }]}
            />
          </Field>
          {form.payment === 'partial' && <AmountField label="المبلغ المدفوع الآن" currency={currency} value={form.paidNow} onChange={(value) => set({ paidNow: value })} />}
        </>
      )}
      {fields.includes('amount') && (
        <AmountField currency={currency} value={form.amount} onChange={(amount) => set({ amount })} full={owed} autoFocus={!needsParty} />
      )}
      {showSource && <SourceField value={form.source} onChange={(source) => set({ source })} />}
      {type === 'customer_payment' && <p className="ac-hint">تحصيل الدين يدخل الخزنة مباشرة ولا يُحتسب مبيعات جديدة.</p>}
      {type === 'customer_debt' && <p className="ac-hint">الدين يُحتسب ضمن مبيعات اليوم عند إقفال اليوم، ولا يدخل نقداً إلى الصندوق.</p>}
      {type === 'register_float' && <FloatFields form={form} set={set} />}
      {fields.includes('reason') && <NoteField label="السبب" required value={form.reason} onChange={(reason) => set({ reason })} />}
      {fields.includes('date') && <DateField value={form.date} onChange={(date) => set({ date })} />}
      {fields.includes('note') && <NoteField value={form.note} onChange={(note) => set({ note })} />}
    </FormShell>
  );
}
