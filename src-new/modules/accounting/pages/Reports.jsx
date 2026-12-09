import { useState } from 'react';
import { Chip, DataState, MoneyPair, PageTitle } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { addDays, dateLabel, formatMoney, monthStart, previousMonth, todayLocal } from '../utils/format';
import { OPERATIONS } from '../utils/operationTypes';

const PERIODS = [
  { id: 'today', label: 'اليوم' },
  { id: 'week', label: 'آخر 7 أيام' },
  { id: 'month', label: 'هذا الشهر' },
  { id: 'last', label: 'الشهر الماضي' },
  { id: 'custom', label: 'فترة مخصصة' },
];

const periodRange = (period, custom) => {
  const today = todayLocal();
  if (period === 'today') return { from: today, to: today };
  if (period === 'week') return { from: addDays(today, -6), to: today };
  if (period === 'last') return previousMonth(today);
  if (period === 'custom') return custom;
  return { from: monthStart(today), to: today };
};

const FIGURES = [
  ['sales', 'المبيعات (الأيام المقفلة)'],
  ['creditSales', 'منها بيع بالدين'],
  ['purchases', 'المشتريات'],
  ['expenses', 'المصاريف'],
  ['salaries', 'الرواتب المدفوعة'],
  ['ownerWithdrawals', 'مسحوبات المالكين'],
];

function RankedList({ title, rows }) {
  if (!rows?.length) return null;
  return (
    <section className="ac-section">
      <h2>{title}</h2>
      <div className="ac-card">
        {rows.map((row) => (
          <div className="ac-list-row" key={`${row.label}-${row.currency}`}><span>{row.label}</span><b>{formatMoney(row.total, row.currency)}</b></div>
        ))}
      </div>
    </section>
  );
}

export default function Reports() {
  const [period, setPeriod] = useState('month');
  const [custom, setCustom] = useState({ from: monthStart(), to: todayLocal() });
  const range = periodRange(period, custom);
  const { data, loading, error } = useAccountingData('/reports', range);

  return (
    <div className="ac-page">
      <PageTitle title="التقارير" subtitle="ملخص الفترة بالدولار والليرة بشكل منفصل" />
      <div className="ac-filters">
        {PERIODS.map((item) => <Chip key={item.id} active={period === item.id} onClick={() => setPeriod(item.id)}>{item.label}</Chip>)}
      </div>
      {period === 'custom' && (
        <div className="ac-date-range">
          <label>من<input type="date" value={custom.from} max={custom.to} onChange={(event) => event.target.value && setCustom({ ...custom, from: event.target.value })} /></label>
          <label>إلى<input type="date" value={custom.to} min={custom.from} max={todayLocal()} onChange={(event) => event.target.value && setCustom({ ...custom, to: event.target.value })} /></label>
        </div>
      )}
      <DataState loading={loading && !data} error={error}>
        {data && (
          <>
            <div className="ac-card">
              {FIGURES.map(([key, label]) => (
                <div className="ac-list-row" key={key}><span>{label}</span><MoneyPair money={data[key]} showZero /></div>
              ))}
            </div>
            <p className="ac-hint">المبيعات تُحسب عند إقفال كل يوم (المعدود بعد العهدة + المدفوع من الصندوق + الديون الجديدة). تحصيل الديون وتسديد الموردين لا يُحتسبان مبيعات أو مشتريات جديدة.</p>
            {data.closings.length > 0 && (
              <section className="ac-section">
                <h2>الأيام المقفلة ({data.closings.length})</h2>
                <div className="ac-card">
                  {data.closings.map((closing) => (
                    <div className="ac-list-row" key={closing.id}><span>{dateLabel(closing.date)}</span><MoneyPair money={closing.sales} /></div>
                  ))}
                </div>
              </section>
            )}
            <RankedList title="المشتريات حسب المورد" rows={data.purchasesByParty} />
            <RankedList title="المصاريف حسب النوع" rows={data.expensesByCategory} />
            <RankedList title="الرواتب حسب الموظف" rows={data.salariesByEmployee} />
            <RankedList title="مسحوبات كل مالك" rows={data.withdrawalsByOwner} />
            {data.treasuryByType.length > 0 && (
              <section className="ac-section">
                <h2>صافي حركة الخزنة حسب النوع</h2>
                <div className="ac-card">
                  {data.treasuryByType.map((row) => (
                    <div className="ac-list-row" key={`${row.type}-${row.currency}`}><span>{OPERATIONS[row.type]?.label || row.type}</span><b>{formatMoney(row.net, row.currency)}</b></div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </DataState>
    </div>
  );
}
