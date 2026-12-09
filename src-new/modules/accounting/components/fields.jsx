import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';
import { CURRENCY_OPTIONS, addDays, formatInput, formatMoney, parseInput, todayLocal } from '../utils/format';
import { PARTY_TYPE_LABEL, balanceText } from '../utils/operationTypes';
import { Alert, Chip, Segmented } from './ui';

export function Field({ label, hint, children }) {
  return (
    <div className="ac-field">
      {label && <label>{label}</label>}
      {children}
      {hint && <small className="ac-hint">{hint}</small>}
    </div>
  );
}

export function CurrencyField({ value, onChange }) {
  return <Field label="العملة"><Segmented options={CURRENCY_OPTIONS} value={value} onChange={onChange} /></Field>;
}

const QUICK = { USD: [5, 10, 20, 50, 100, 200], LBP: [50000, 100000, 200000, 500000, 1000000] };

export function AmountField({ label = 'المبلغ', currency, value, onChange, full, autoFocus, quick = true }) {
  const set = (raw) => {
    const cleaned = parseInput(raw);
    onChange(currency === 'LBP' ? cleaned.replace(/\D/g, '') : cleaned.replace(/[^\d.]/g, ''));
  };
  return (
    <Field label={label}>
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
      {quick && (
        <div className="ac-quick">
          {full && full > 0 && <Chip active={Number(value) === full} onClick={() => onChange(String(full))}>الكل {formatMoney(full, currency)}</Chip>}
          {QUICK[currency].map((amount) => (
            <Chip key={amount} active={Number(value) === amount} onClick={() => onChange(String(amount))}>{amount.toLocaleString('en-US')}</Chip>
          ))}
        </div>
      )}
    </Field>
  );
}

export function SourceField({ value, onChange }) {
  return (
    <Field
      label="من أين دُفع المبلغ؟"
      hint={value === 'register' ? 'من نقد الصندوق اليومي: يُضاف إلى مبيعات اليوم عند الإقفال' : value === 'treasury' ? 'من الخزنة: ينقص رصيد الخزنة مباشرة' : ''}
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

export function PartyPicker({ parties, types, value, onChange, onCreated, label = 'اختر الطرف', canCreate = true }) {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [newType, setNewType] = useState(types[0]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const creatable = canCreate && types.some((type) => ['wholesale', 'supplier', 'customer'].includes(type));

  const list = useMemo(() => parties
    .filter((party) => types.includes(party.type) && party.active)
    .sort((a, b) => (b.uses - a.uses) || a.name.localeCompare(b.name, 'ar')), [parties, types]);
  const shown = query ? list.filter((party) => party.name.includes(query)) : list;

  const create = async () => {
    setSaving(true);
    setError('');
    try {
      const { data } = await accountingApi.post('/parties', { type: newType, name });
      onCreated(data);
      onChange(data.id);
      setCreating(false);
      setName('');
    } catch (requestError) {
      setError(accountingErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Field label={label}>
      {list.length > 6 && (
        <div className="ac-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث بالاسم" aria-label="بحث" /></div>
      )}
      <div className="ac-party-list">
        {shown.slice(0, 40).map((party) => (
          <button type="button" key={party.id} className={`ac-party-chip ${value === party.id ? 'is-active' : ''}`} onClick={() => onChange(party.id)}>
            <strong>{party.name}</strong>
            <small>{types.length > 1 ? `${PARTY_TYPE_LABEL[party.type]}${balanceText(party) ? ' • ' : ''}` : ''}{balanceText(party)}</small>
          </button>
        ))}
        {creatable && !creating && (
          <button type="button" className="ac-party-chip ac-party-add" onClick={() => setCreating(true)}><Plus size={16} /> جديد</button>
        )}
      </div>
      {!list.length && !creating && <small className="ac-hint">لا يوجد أطراف بعد{creatable ? '، أضف الأول بزر «جديد»' : ''}.</small>}
      {creating && (
        <div className="ac-inline-create">
          {types.length > 1 && (
            <Segmented value={newType} onChange={setNewType} options={types.map((type) => ({ value: type, label: PARTY_TYPE_LABEL[type] }))} />
          )}
          <input className="ac-text" value={name} onChange={(event) => setName(event.target.value)} placeholder="الاسم" autoFocus />
          {error && <Alert tone="error">{error}</Alert>}
          <div className="ac-row-actions">
            <button type="button" className="ac-btn ac-btn-primary" disabled={saving || name.trim().length < 2} onClick={create}>حفظ</button>
            <button type="button" className="ac-btn" onClick={() => setCreating(false)}>إلغاء</button>
          </div>
        </div>
      )}
    </Field>
  );
}
