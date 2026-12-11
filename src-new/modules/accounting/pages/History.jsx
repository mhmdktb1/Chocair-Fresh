import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Field } from '../components/fields';
import OperationDetail from '../components/OperationDetail';
import { Chip, DataState, OperationRow, PageTitle, Segmented, Sheet } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { addDays, dateLabel, monthStart, todayLocal } from '../utils/format';
import { EXPENSE_CATEGORIES, HISTORY_FILTERS, PARTY_TYPE_LABEL } from '../utils/operationTypes';

const RANGES = [
  { id: 'today', label: 'اليوم' },
  { id: 'week', label: 'آخر 7 أيام' },
  { id: 'month', label: 'هذا الشهر' },
  { id: 'all', label: 'الكل' },
];

const SORTS = [
  { value: 'date_desc', label: 'الأحدث' },
  { value: 'date_asc', label: 'الأقدم' },
  { value: 'amount_desc', label: 'الأكبر' },
  { value: 'amount_asc', label: 'الأصغر' },
];

const SOURCES = [
  { value: '', label: 'الكل' },
  { value: 'register', label: 'الصندوق اليومي' },
  { value: 'treasury', label: 'الخزنة' },
];

const LEDGER_LABEL = { landlord: 'المؤجّر', treasury: 'حركات الخزنة', expenses: 'المصاريف', register_out: 'من الصندوق', register_in: 'دخل الصندوق' };

const presetRange = (id) => {
  const today = todayLocal();
  if (id === 'today') return { from: today, to: today };
  if (id === 'week') return { from: addDays(today, -6), to: today };
  if (id === 'month') return { from: monthStart(today), to: today };
  return {};
};

export default function History() {
  const [params, setParams] = useSearchParams();
  const [limit, setLimit] = useState(60);
  const [openId, setOpenId] = useState(null);
  const [filtering, setFiltering] = useState(false);
  const get = (key) => params.get(key) || '';
  const update = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setParams(next, { replace: true });
    setLimit(60);
  };

  const all = get('all') === '1';
  const defaults = all ? {} : presetRange('month');
  const from = get('from') || defaults.from || '';
  const to = get('to') || defaults.to || '';
  const query = {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(get('type') ? { type: get('type') } : {}),
    ...(get('partyId') ? { partyId: get('partyId') } : {}),
    ...(get('category') ? { category: get('category') } : {}),
    ...(get('ledger') ? { ledger: get('ledger') } : {}),
    ...(get('source') ? { source: get('source') } : {}),
    ...(get('q') ? { q: get('q') } : {}),
    sort: get('sort') || 'date_desc',
    ...(get('voided') === '1' ? {} : { status: 'active' }),
    limit,
  };
  const { data, loading, error } = useAccountingData('/operations', query);
  const parties = useAccountingData('/parties', { includeInactive: true });
  const partyName = parties.data?.find((party) => party.id === get('partyId'))?.name;

  const groups = useMemo(() => {
    const map = new Map();
    (data?.operations || []).forEach((op) => map.set(op.date, [...(map.get(op.date) || []), op]));
    return [...map.entries()];
  }, [data]);

  const setRange = (id) => update(id === 'all' ? { all: '1', from: '', to: '' } : { all: '', ...presetRange(id) });
  const activeRange = RANGES.find((item) => {
    if (item.id === 'all') return all;
    if (all) return false;
    const range = presetRange(item.id);
    return range.from === from && range.to === to;
  })?.id;

  const chips = [
    from || to ? { key: 'range', label: `${from || '…'} ← ${to || '…'}`, clear: { from: '', to: '', all: '1' } } : null,
    get('type') ? { key: 'type', label: HISTORY_FILTERS.find((item) => item.types === get('type'))?.label || 'نوع محدد', clear: { type: '' } } : null,
    get('partyId') ? { key: 'party', label: partyName || 'طرف محدد', clear: { partyId: '' } } : null,
    get('category') ? { key: 'category', label: get('category'), clear: { category: '' } } : null,
    get('ledger') ? { key: 'ledger', label: LEDGER_LABEL[get('ledger')] || get('ledger'), clear: { ledger: '' } } : null,
    get('source') ? { key: 'source', label: get('source') === 'register' ? 'من الصندوق' : 'من الخزنة', clear: { source: '' } } : null,
    get('voided') === '1' ? { key: 'voided', label: 'مع الملغاة', clear: { voided: '' } } : null,
  ].filter(Boolean);

  return (
    <div className="ac-page">
      <PageTitle
        title="السجل"
        action={(
          <button type="button" className="ac-btn" onClick={() => setFiltering(true)}>
            <SlidersHorizontal size={16} /> تصفية{chips.length > 0 ? ` (${chips.length})` : ''}
          </button>
        )}
      />
      <div className="ac-search ac-search-bar">
        <Search size={18} />
        <input value={get('q')} onChange={(event) => update({ q: event.target.value })} placeholder="ابحث بالاسم أو الوصف أو الملاحظة" aria-label="بحث" />
      </div>
      {chips.length > 0 && (
        <div className="ac-chipbar">
          {chips.map((chip) => (
            <button type="button" key={chip.key} className="ac-chip is-active ac-chip-x" onClick={() => update(chip.clear)}>{chip.label}<X size={13} /></button>
          ))}
        </div>
      )}
      {data && <p className="ac-hint">{data.total} عملية</p>}
      <DataState loading={loading && !data} error={error} empty={data && !data.operations.length} emptyText="لا توجد عمليات مطابقة">
        {groups.map(([date, operations]) => (
          <section key={date} className="ac-section">
            <h2 className="ac-day-title">{dateLabel(date)} <small><bdi dir="ltr">{date}</bdi></small></h2>
            <div className="ac-card ac-op-list ac-compact-list">
              {operations.map((op) => <OperationRow key={op.id} op={op} showDate={false} onClick={() => setOpenId(op.id)} />)}
            </div>
          </section>
        ))}
        {data && data.total > data.operations.length && (
          <button type="button" className="ac-btn ac-btn-block" onClick={() => setLimit((value) => value + 60)}>عرض المزيد</button>
        )}
      </DataState>

      <Sheet open={filtering} onClose={() => setFiltering(false)} title="تصفية السجل">
        <Field label="النوع">
          <div className="ac-chipbar">
            {HISTORY_FILTERS.map((item) => <Chip key={item.id} active={get('type') === item.types} onClick={() => update({ type: item.types })}>{item.label}</Chip>)}
          </div>
        </Field>
        <Field label="الفترة">
          <div className="ac-chipbar">
            {RANGES.map((item) => <Chip key={item.id} active={activeRange === item.id} onClick={() => setRange(item.id)}>{item.label}</Chip>)}
          </div>
          <div className="ac-date-range">
            <label>من<input type="date" value={from} max={to || todayLocal()} onChange={(event) => update({ from: event.target.value, all: '' })} /></label>
            <label>إلى<input type="date" value={to} min={from} max={todayLocal()} onChange={(event) => update({ to: event.target.value, all: '' })} /></label>
          </div>
        </Field>
        <Field label="الطرف (مورد، زبون، موظف، مالك)">
          <select className="ac-text" value={get('partyId')} onChange={(event) => update({ partyId: event.target.value })}>
            <option value="">الكل</option>
            {(parties.data || []).map((party) => <option key={party.id} value={party.id}>{party.name} — {PARTY_TYPE_LABEL[party.type]}</option>)}
          </select>
        </Field>
        <Field label="نوع المصروف">
          <div className="ac-chipbar">
            {[...EXPENSE_CATEGORIES.filter((item) => item !== 'أخرى'), 'إيجار', 'كهرباء'].map((item) => (
              <Chip key={item} active={get('category') === item} onClick={() => update({ category: get('category') === item ? '' : item, ledger: get('category') === item ? get('ledger') : 'expenses' })}>{item}</Chip>
            ))}
          </div>
        </Field>
        <Field label="مصدر المبلغ">
          <Segmented value={get('source')} onChange={(source) => update({ source })} options={SOURCES} />
        </Field>
        <Field label="عمليات المؤجّر فقط">
          <Segmented value={get('ledger') === 'landlord' ? 'yes' : 'no'} onChange={(value) => update({ ledger: value === 'yes' ? 'landlord' : '', category: '' })} options={[{ value: 'no', label: 'الكل' }, { value: 'yes', label: 'المؤجّر فقط' }]} />
        </Field>
        <Field label="الترتيب">
          <Segmented value={get('sort') || 'date_desc'} onChange={(sort) => update({ sort })} options={SORTS} />
        </Field>
        <Field label="العمليات الملغاة">
          <Segmented value={get('voided') === '1' ? 'yes' : 'no'} onChange={(value) => update({ voided: value === 'yes' ? '1' : '' })} options={[{ value: 'no', label: 'إخفاء' }, { value: 'yes', label: 'إظهار' }]} />
        </Field>
        <button type="button" className="ac-btn ac-btn-primary ac-btn-block" onClick={() => setFiltering(false)}>تم</button>
      </Sheet>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
