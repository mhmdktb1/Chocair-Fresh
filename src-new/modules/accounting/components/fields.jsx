import { useMemo, useState } from 'react';
import { ChevronLeft, Plus, Search, UserRound } from 'lucide-react';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';
import { CURRENCY_OPTIONS, addDays, dateLabel, formatInput, formatMoney, parseInput, todayLocal } from '../utils/format';
import { PARTY_TYPE_LABEL, balanceText } from '../utils/operationTypes';
import { Collapsible } from './Collapsible';
import InfoTip from './InfoTip';
import { Alert, Chip, Segmented, Sheet } from './ui';

export function Field({ label, hint, tip, children }) {
  return (
    <div className="ac-field">
      {label && <label>{label}{tip && <InfoTip title={label}>{tip}</InfoTip>}</label>}
      {children}
      {hint && <small className="ac-hint">{hint}</small>}
    </div>
  );
}

export function CurrencyField({ value, onChange }) {
  return <Field label="العملة"><Segmented options={CURRENCY_OPTIONS} value={value} onChange={onChange} /></Field>;
}

// Manual entry only: no preset amounts. `remaining` is shown as plain information.
export function AmountField({ label = 'المبلغ', currency, value, onChange, remaining, autoFocus, tip }) {
  const set = (raw) => {
    const cleaned = parseInput(raw);
    onChange(currency === 'LBP' ? cleaned.replace(/\D/g, '') : cleaned.replace(/[^\d.]/g, ''));
  };
  return (
    <Field label={label} tip={tip} hint={remaining > 0 ? `المتبقي: ${formatMoney(remaining, currency)}` : ''}>
      <div className="ac-amount">
        <input
          className="ac-amount-input"
          inputMode={currency === 'LBP' ? 'numeric' : 'decimal'}
          autoComplete="off"
          placeholder="0"
          value={formatInput(value)}
          onChange={(event) => set(event.target.value)}
          autoFocus={autoFocus}
          aria-label={label}
        />
        <span className="ac-amount-unit">{currency === 'USD' ? '$' : 'ل.ل'}</span>
      </div>
    </Field>
  );
}

export function SourceField({ value, onChange }) {
  return (
    <Field
      label="من أين دُفع المبلغ؟"
      tip={'الصندوق اليومي: نقد اليوم في الدرج. يُضاف المبلغ إلى مبيعات اليوم عند الإقفال.\n\nالخزنة: النقد المتراكم. ينقص رصيد الخزنة مباشرة ولا يدخل في مبيعات اليوم.'}
    >
      <Segmented
        value={value}
        onChange={onChange}
        options={[{ value: 'register', label: 'الصندوق اليومي' }, { value: 'treasury', label: 'الخزنة' }]}
      />
    </Field>
  );
}

export function DateField({ value, onChange }) {
  const today = todayLocal();
  return (
    <Field label="التاريخ">
      <div className="ac-date">
        <Chip active={value === today} onClick={() => onChange(today)}>اليوم</Chip>
        <Chip active={value === addDays(today, -1)} onClick={() => onChange(addDays(today, -1))}>أمس</Chip>
        <input type="date" value={value} max={today} onChange={(event) => event.target.value && onChange(event.target.value)} aria-label="التاريخ" />
      </div>
    </Field>
  );
}

export function NoteField({ value, onChange, label = 'ملاحظة (اختياري)', required }) {
  return (
    <Field label={label}>
      <input className="ac-text" value={value} maxLength={300} onChange={(event) => onChange(event.target.value)} placeholder={required ? 'اكتب السبب' : ''} />
    </Field>
  );
}

// Date and note rarely change, so they stay folded away until needed.
export function ExtraOptions({ date, onDate, note, onNote, noteLabel }) {
  const changed = date !== todayLocal() || Boolean(note);
  return (
    <Collapsible
      key={changed ? 'open' : 'closed'}
      title="خيارات إضافية"
      summary={`${dateLabel(date)}${note ? ' • ملاحظة' : ''}`}
      defaultOpen={changed}
    >
      <DateField value={date} onChange={onDate} />
      {onNote && <NoteField value={note} onChange={onNote} label={noteLabel} />}
    </Collapsible>
  );
}

const CREATABLE = ['wholesale', 'supplier', 'customer'];

const partyHint = (party, showType) => [showType ? PARTY_TYPE_LABEL[party.type] : '', balanceText(party)].filter(Boolean).join(' • ');

function PartyRow({ party, showType, active, onPick }) {
  return (
    <button type="button" className={`ac-picker-row ${active ? 'is-active' : ''}`} onClick={() => onPick(party.id)}>
      <span className="ac-picker-avatar"><UserRound size={18} /></span>
      <span className="ac-picker-name"><strong>{party.name}</strong>{partyHint(party, showType) && <small>{partyHint(party, showType)}</small>}</span>
      {active && <span className="ac-picker-check">✓</span>}
    </button>
  );
}

// One compact field: tap to open a searchable list, with "add new" built in.
export function PartyPicker({ parties, types, value, onChange, onCreated, label = 'اختر الطرف', canCreate = true }) {
  const creatableTypes = canCreate ? types.filter((type) => CREATABLE.includes(type)) : [];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState(creatableTypes[0]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const list = useMemo(() => parties
    .filter((party) => types.includes(party.type) && party.active)
    .sort((a, b) => (b.uses - a.uses) || a.name.localeCompare(b.name, 'ar')), [parties, types]);
  const selected = parties.find((party) => party.id === value);
  const term = query.trim().toLowerCase();
  const shown = term ? list.filter((party) => party.name.toLowerCase().includes(term)) : list;
  const exact = term && list.some((party) => party.name.toLowerCase() === term);

  const close = () => {
    setOpen(false);
    setCreating(false);
    setQuery('');
    setError('');
  };
  const pick = (id) => {
    onChange(id);
    close();
  };
  const startCreate = () => {
    setNewName(query.trim());
    setNewType(creatableTypes[0]);
    setCreating(true);
  };
  const create = async () => {
    setSaving(true);
    setError('');
    try {
      const { data } = await accountingApi.post('/parties', { type: newType, name: newName });
      onCreated(data);
      pick(data.id);
    } catch (requestError) {
      setError(accountingErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Field label={label}>
      <button type="button" className={`ac-picker ${selected ? 'has-value' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="ac-picker-avatar"><UserRound size={18} /></span>
        <span className="ac-picker-name">
          <strong>{selected ? selected.name : 'اضغط للاختيار'}</strong>
          {selected && partyHint(selected, types.length > 1) && <small>{partyHint(selected, types.length > 1)}</small>}
        </span>
        <ChevronLeft size={18} />
      </button>

      <Sheet open={open} onClose={close} title={creating ? 'إضافة جديد' : label}>
        {creating ? (
          <div className="ac-inline-create">
            {creatableTypes.length > 1 && (
              <Segmented value={newType} onChange={setNewType} options={creatableTypes.map((type) => ({ value: type, label: PARTY_TYPE_LABEL[type] }))} />
            )}
            <input className="ac-text" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="الاسم" autoFocus aria-label="الاسم" />
            {error && <Alert tone="error">{error}</Alert>}
            <div className="ac-row-actions">
              <button type="button" className="ac-btn ac-btn-primary" disabled={saving || newName.trim().length < 2} onClick={create}>حفظ واختيار</button>
              <button type="button" className="ac-btn" onClick={() => setCreating(false)}>رجوع</button>
            </div>
          </div>
        ) : (
          <>
            <div className="ac-search">
              <Search size={18} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث بالاسم" aria-label="بحث" autoFocus />
            </div>
            <div className="ac-picker-list">
              {shown.map((party) => <PartyRow key={party.id} party={party} showType={types.length > 1} active={party.id === value} onPick={pick} />)}
              {!shown.length && <p className="ac-state">{list.length ? 'لا توجد نتيجة مطابقة' : 'لا يوجد أحد بعد'}</p>}
            </div>
            {creatableTypes.length > 0 && !exact && (
              <button type="button" className="ac-picker-add" onClick={startCreate}>
                <Plus size={18} /> {term ? `إضافة «${query.trim()}» كطرف جديد` : 'إضافة طرف جديد'}
              </button>
            )}
          </>
        )}
      </Sheet>
    </Field>
  );
}
