import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useOperationDraft } from '../hooks/useOperationDraft';
import { useAccountingData } from '../hooks/useAccountingData';
import { formatMoney, todayLocal } from '../utils/format';
import { EXPENSE_CATEGORIES, OPERATIONS } from '../utils/operationTypes';
import {
  AmountField,
  CurrencyField,
  ExtraOptions,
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
  landlord_take: ['currency', 'amount', 'purpose', 'source', 'date', 'note'],
  landlord_settle: ['currency', 'amount', 'applyTo', 'destination', 'date', 'note'],
  landlord_offset: ['currency', 'amount', 'component', 'date', 'note'],
  landlord_rent: ['amount', 'note'],
  electricity_bill: ['month', 'currency', 'total', 'source', 'date', 'note'],
  treasury_other: ['direction', 'currency', 'amount', 'reason', 'date'],
  opening_balance: ['kind', 'party', 'currency', 'amount', 'date'],
  register_float: ['float', 'date'],
};
const PAYMENT_TYPES = ['supplier_payment', 'customer_payment'];
const LANDLORD_TYPES = ['landlord_take', 'landlord_settle', 'landlord_offset', 'landlord_rent', 'electricity_bill'];

const LANDLORD_PARTS = {
  rent: 'الإيجار',
  loan: 'القروض والسحوبات',
  electricity: 'حصة الكهرباء',
  opening: 'الرصيد الافتتاحي',
};
const SETTLE_TIP = 'اختر الجزء الذي يسدّده هذا المبلغ، وأين ذهب النقد.\n\nالخزنة: تزيد الخزنة.\nالصندوق اليومي: يدخل درج اليوم ولا يُحتسب مبيعات عند الإقفال.\nخارج صندوقنا: لم يدخل أي نقد عندنا (مثلاً دفعه الزبون له مباشرة).';

const positive = (value) => Number(value) > 0;

const AMOUNT_TIPS = {
  customer_payment: 'تحصيل الدين يدخل الخزنة مباشرة ولا يُحتسب مبيعات جديدة (المبيعة احتُسبت عند تسجيل الدين).',
  customer_debt: 'الدين يُحتسب ضمن مبيعات اليوم عند إقفال اليوم، ولا يدخل نقداً إلى الصندوق.',
  supplier_payment: 'تسديد دين قائم: لا يُحتسب مشتريات جديدة.',
  owner_withdrawal: 'يُسجَّل باسم المالك ويؤثر على المصدر الذي تختاره.',
};

function FloatFields({ form, set }) {
  const { data } = useAccountingData('/overview');
  return (
    <>
            <AmountField
              label="العهدة الجديدة بالدولار"
              tip={`العهدة هي النقد الثابت الذي يبقى في الصندوق كل يوم، وعند الإقفال يُحوَّل إلى الخزنة ما يزيد عنها فقط.\n\nالحالية: ${formatMoney(data?.float?.USD || 0, 'USD')} و ${formatMoney(data?.float?.LBP || 0, 'LBP')}\n\nاترك الحقل فارغاً إن لم يتغير.`}
              currency="USD"
              value={form.floatUSD}
              onChange={(floatUSD) => set({ floatUSD })}
            />
            <AmountField label="العهدة الجديدة بالليرة" currency="LBP" value={form.floatLBP} onChange={(floatLBP) => set({ floatLBP })} />
            <Field label="مصدر الفرق" tip="اختر «من/إلى الخزنة» إن كان الفرق يُؤخذ من الخزنة أو يُعاد إليها. اختر «موجودة أصلاً» إن كان المبلغ موجوداً فعلاً في الدرج دون أثر على الخزنة.">
        <Segmented
          value={form.adjustTreasury}
          onChange={(adjustTreasury) => set({ adjustTreasury })}
                options={[{ value: true, label: 'من/إلى الخزنة' }, { value: false, label: 'موجودة أصلاً' }]}
        />
      </Field>
    </>
  );
}

export default function GenericForm({ type, initial, editId, parties, onPartyCreated }) {
  const [search] = useSearchParams();
  const fields = FIELDS[type];
  const meta = OPERATIONS[type];
  const [form, setForm] = useState(() => ({
    date: todayLocal(),
    note: '',
    currency: localStorage.getItem('acct:currency') || 'USD',
    source: localStorage.getItem('acct:source') || 'register',
    partyId: search.get('party') || '',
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
    purpose: 'loan',
    applyTo: 'loan',
    destination: 'treasury',
    component: 'loan',
    month: todayLocal().slice(0, 7),
    openDir: 'owes_us',
    ...(search.get('currency') ? { currency: search.get('currency') } : {}),
    ...initial,
  }));

  const set = (patch) => {
    if (patch.currency) localStorage.setItem('acct:currency', patch.currency);
    if (patch.source) localStorage.setItem('acct:source', patch.source);
    setForm((current) => ({ ...current, ...patch }));
  };

  const isLandlord = LANDLORD_TYPES.includes(type);
  const landlord = useAccountingData(isLandlord ? '/landlord' : null).data;
  const party = parties.find((item) => item.id === form.partyId);
  const currency = type === 'employee_payment' ? (party?.currency || 'USD') : form.currency;
  const needsParty = fields.includes('party') && (type !== 'opening_balance' || form.kind === 'party');
  const showSource = fields.includes('source') || (type === 'purchase' && form.payment !== 'credit');
  const landlordBalance = landlord?.balance?.[currency] || {};
  let owed = 0;
  if (PAYMENT_TYPES.includes(type)) owed = party?.balance?.[currency];
  else if (type === 'employee_payment') owed = party?.salary?.remaining;
  else if (type === 'landlord_settle') owed = landlordBalance[form.applyTo];
  else if (type === 'landlord_offset') owed = Math.min(landlordBalance[form.component] || 0, -(landlordBalance.rent || 0));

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
  const salaryTip = party?.salary
    ? `الراتب الشهري: ${formatMoney(party.salary.monthlySalary, party.currency)}\nالمتبقي هذا الشهر: ${formatMoney(party.salary.remainingThisMonth, party.currency)}\nالرصيد الكلي المتبقي: ${formatMoney(party.salary.remaining, party.currency)}`
    : undefined;
  const amountTip = type === 'employee_payment' ? salaryTip : AMOUNT_TIPS[type];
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
  if (type === 'opening_balance') {
    data.kind = form.kind;
    if (party?.type === 'landlord') data.direction = form.openDir;
  }
  if (type === 'landlord_take') data.purpose = form.purpose;
  if (type === 'landlord_settle') {
    data.applyTo = form.applyTo;
    data.destination = form.destination;
  }
  if (type === 'landlord_offset') data.component = form.component;
  if (type === 'electricity_bill') {
    data.month = form.month;
    data.total = form.total;
  }
  if (type === 'register_float') {
    data.target = { USD: form.floatUSD, LBP: form.floatLBP };
    data.adjustTreasury = form.adjustTreasury;
  }

  const ready = (!needsParty || Boolean(form.partyId))
    && (!fields.includes('amount') || positive(form.amount))
    && (type !== 'electricity_bill' || (positive(form.total) && /^\d{4}-\d{2}$/.test(form.month)))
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
      {type === 'expense' && (
        <Field label="نوع المصروف">
          <div className="ac-quick">
            {EXPENSE_CATEGORIES.map((category) => <Chip key={category} active={form.category === category} onClick={() => set({ category })}>{category}</Chip>)}
          </div>
          <input className="ac-text" value={form.category} maxLength={40} onChange={(event) => set({ category: event.target.value })} placeholder="أو اكتب نوعاً آخر" />
        </Field>
      )}
      {type === 'electricity_bill' && (
        <>
          <Field label="شهر الفاتورة" tip="تُسجَّل حصتنا مصروفاً في هذا الشهر، وحصة المؤجّر مستحقة عليه. يخرج المبلغ كاملاً من المصدر الذي تختاره.">
            <input className="ac-text" type="month" value={form.month} max={todayLocal().slice(0, 7)} onChange={(event) => event.target.value && set({ month: event.target.value })} />
          </Field>
          <CurrencyField value={form.currency} onChange={(value) => set({ currency: value })} />
          <AmountField label="قيمة الفاتورة كاملة" currency={currency} value={form.total} onChange={(total) => set({ total })} autoFocus />
          {positive(form.total) && landlord && (
            <p className="ac-hint">
              حصتنا ({landlord.settings.electricityShopPct}%): {formatMoney((Number(form.total) * landlord.settings.electricityShopPct) / 100, currency)} • حصة المؤجّر: {formatMoney((Number(form.total) * (100 - landlord.settings.electricityShopPct)) / 100, currency)}
            </p>
          )}
        </>
      )}
      {type === 'landlord_take' && (
        <Field label="ما هذا المبلغ؟" tip="قرض أو سحب: دين على المؤجّر لا يخفّض الإيجار تلقائياً.\n\nدفعة إيجار: تُحسب من الإيجار المستحق عليه.">
          <Segmented value={form.purpose} onChange={(purpose) => set({ purpose })} options={[{ value: 'loan', label: 'قرض / سحب' }, { value: 'rent', label: 'دفعة من الإيجار' }]} />
        </Field>
      )}
      {type === 'landlord_settle' && (
        <Field label="ماذا يسدّد؟" tip={SETTLE_TIP}>
          <div className="ac-quick">
            {Object.entries(LANDLORD_PARTS).map(([key, label]) => <Chip key={key} active={form.applyTo === key} onClick={() => set({ applyTo: key })}>{label}</Chip>)}
          </div>
        </Field>
      )}
      {type === 'landlord_offset' && (
        <Field label="ما الذي يُخصم من الإيجار؟" tip="يُقاصّ مبلغ يدين به المؤجّر لنا مقابل إيجار مستحق له، دون أي نقد.">
          <div className="ac-quick">
            {['loan', 'electricity', 'opening'].map((key) => <Chip key={key} active={form.component === key} onClick={() => set({ component: key })}>{LANDLORD_PARTS[key]}</Chip>)}
          </div>
        </Field>
      )}
      {fields.includes('currency') && type !== 'electricity_bill' && <CurrencyField value={form.currency} onChange={(value) => set({ currency: value })} />}
      {type === 'opening_balance' && form.kind === 'party' && party?.type === 'landlord' && (
        <Field label="اتجاه الرصيد">
          <Segmented value={form.openDir} onChange={(openDir) => set({ openDir })} options={[{ value: 'owes_us', label: 'المؤجّر مدين لنا' }, { value: 'we_owe', label: 'نحن ندين للمؤجّر' }]} />
        </Field>
      )}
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
        <AmountField currency={currency} value={form.amount} onChange={(amount) => set({ amount })} remaining={owed} tip={amountTip} autoFocus={!needsParty} />
      )}
      {showSource && <SourceField value={form.source} onChange={(source) => set({ source })} />}
      {type === 'landlord_settle' && (
        <Field label="أين ذهب النقد؟" tip={SETTLE_TIP}>
          <Segmented
            value={form.destination}
            onChange={(destination) => set({ destination })}
            options={[{ value: 'treasury', label: 'الخزنة' }, { value: 'register', label: 'الصندوق اليومي' }, { value: 'external', label: 'خارج صندوقنا' }]}
          />
        </Field>
      )}
      {type === 'register_float' && <FloatFields form={form} set={set} />}
      {fields.includes('reason') && <NoteField label="السبب" required value={form.reason} onChange={(reason) => set({ reason })} />}
      <ExtraOptions date={form.date} onDate={(date) => set({ date })} note={fields.includes('note') ? form.note : undefined} onNote={fields.includes('note') ? (note) => set({ note }) : undefined} />
    </FormShell>
  );
}
