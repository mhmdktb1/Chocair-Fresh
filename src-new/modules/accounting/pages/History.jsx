import { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Field } from '../components/fields';
import OperationDetail from '../components/OperationDetail';
import { Chip, DataState, OperationRow, PageTitle, Segmented, Sheet } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { addDays, dateLabel, monthStart, todayLocal } from '../utils/format';
import { HISTORY_FILTERS } from '../utils/operationTypes';

const RANGES = [
  { id: 'today', label: 'اليوم' },
  { id: 'week', label: 'آخر 7 أيام' },
  { id: 'month', label: 'هذا الشهر' },
  { id: 'all', label: 'الكل' },
];

const rangeParams = (range) => {
  const today = todayLocal();
  if (range === 'today') return { from: today, to: today };
  if (range === 'week') return { from: addDays(today, -6), to: today };
  if (range === 'month') return { from: monthStart(today), to: today };
  return {};
};

export default function History() {
  const [filter, setFilter] = useState('all');
  const [range, setRange] = useState('month');
  const [showVoided, setShowVoided] = useState(false);
  const [limit, setLimit] = useState(60);
  const [openId, setOpenId] = useState(null);
  const [filtering, setFiltering] = useState(false);
  const activeFilters = (filter !== 'all' ? 1 : 0) + (range !== 'month' ? 1 : 0) + (showVoided ? 1 : 0);
  const types = HISTORY_FILTERS.find((item) => item.id === filter).types;
  const { data, loading, error } = useAccountingData('/operations', {
    ...rangeParams(range),
    ...(types ? { type: types } : {}),
    ...(showVoided ? {} : { status: 'active' }),
    limit,
  });

  const groups = useMemo(() => {
    const map = new Map();
    (data?.operations || []).forEach((op) => map.set(op.date, [...(map.get(op.date) || []), op]));
    return [...map.entries()];
  }, [data]);

  return (
    <div className="ac-page">
      <PageTitle
        title="السجل"
        action={(
          <button type="button" className="ac-btn" onClick={() => setFiltering(true)}>
            <SlidersHorizontal size={16} /> تصفية{activeFilters > 0 ? ` (${activeFilters})` : ''}
          </button>
        )}
      />
      <DataState loading={loading && !data} error={error} empty={data && !data.operations.length} emptyText="لا توجد عمليات في هذه الفترة">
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
            {HISTORY_FILTERS.map((item) => <Chip key={item.id} active={filter === item.id} onClick={() => { setFilter(item.id); setLimit(60); }}>{item.label}</Chip>)}
          </div>
        </Field>
        <Field label="الفترة">
          <div className="ac-chipbar">
            {RANGES.map((item) => <Chip key={item.id} active={range === item.id} onClick={() => { setRange(item.id); setLimit(60); }}>{item.label}</Chip>)}
          </div>
        </Field>
        <Field label="العمليات الملغاة">
          <Segmented value={showVoided} onChange={setShowVoided} options={[{ value: false, label: 'إخفاء' }, { value: true, label: 'إظهار' }]} />
        </Field>
        <button type="button" className="ac-btn ac-btn-primary ac-btn-block" onClick={() => setFiltering(false)}>تم</button>
      </Sheet>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
