import { useMemo, useState } from 'react';
import OperationDetail from '../components/OperationDetail';
import { Chip, DataState, OperationRow, PageTitle } from '../components/ui';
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
      <PageTitle title="سجل العمليات" subtitle="كل عملية مسجّلة، ويمكن تعديلها أو إلغاؤها دون إتلاف الحسابات" />
      <div className="ac-filters">
        {HISTORY_FILTERS.map((item) => <Chip key={item.id} active={filter === item.id} onClick={() => { setFilter(item.id); setLimit(60); }}>{item.label}</Chip>)}
      </div>
      <div className="ac-filters">
        {RANGES.map((item) => <Chip key={item.id} active={range === item.id} onClick={() => { setRange(item.id); setLimit(60); }}>{item.label}</Chip>)}
        <Chip active={showVoided} onClick={() => setShowVoided((value) => !value)}>إظهار الملغاة</Chip>
      </div>
      <DataState loading={loading && !data} error={error} empty={data && !data.operations.length} emptyText="لا توجد عمليات في هذه الفترة">
        {groups.map(([date, operations]) => (
          <section key={date} className="ac-section">
            <h2 className="ac-day-title">{dateLabel(date)} <small><bdi dir="ltr">{date}</bdi></small></h2>
            <div className="ac-card ac-op-list">
              {operations.map((op) => <OperationRow key={op.id} op={op} showDate={false} onClick={() => setOpenId(op.id)} />)}
            </div>
          </section>
        ))}
        {data && data.total > data.operations.length && (
          <button type="button" className="ac-btn ac-btn-block" onClick={() => setLimit((value) => value + 60)}>عرض المزيد</button>
        )}
      </DataState>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
