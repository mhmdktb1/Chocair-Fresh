import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkline } from '../components/charts';
import OperationDetail from '../components/OperationDetail';
import { Alert, Chip, DataState, MoneyPair, PageTitle, Sheet } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { addDays, CURRENCY_LABEL, dateLabel, formatMoney, monthStart, previousMonth, todayLocal } from '../utils/format';

const TITLES = { customers: 'ديون الزبائن', purchases: 'المشتريات', sales: 'المبيعات', treasury: 'الخزنة', landlord: 'حساب المؤجّر' };
const PERIODS = [
  ['week', 'هذا الأسبوع'], ['days7', 'آخر ٧ أيام'], ['month', 'هذا الشهر'],
  ['last', 'الشهر الماضي'], ['year', 'هذه السنة'], ['custom', 'فترة مخصصة'],
];

function rangeFor(period, custom) {
  const today = todayLocal();
  if (period === 'custom') return custom;
  if (period === 'last') return previousMonth(today);
  if (period === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  if (period === 'days7') return { from: addDays(today, -6), to: today };
  if (period === 'week') {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    return { from: addDays(today, -((weekday + 6) % 7)), to: today };
  }
  return { from: monthStart(today), to: today };
}

const matchesMetric = (entry, metric) => {
  if (!metric) return true;
  if (metric === 'rentAccrued') return entry.type === 'landlord_rent';
  if (metric === 'rentPaid') return entry.type === 'landlord_take' && entry.payload?.purpose === 'rent';
  if (metric === 'rentOffset') return entry.type === 'landlord_offset';
  if (metric === 'given') return entry.type === 'landlord_take';
  if (metric === 'electricityTotal' || metric === 'electricityShare') return entry.type === 'electricity_bill';
  if (metric === 'in') return entry.matchingEffects.some((effect) => effect.amount > 0);
  if (metric === 'out') return entry.matchingEffects.some((effect) => effect.amount < 0);
  if (metric === 'credit') return entry.type === 'customer_debt';
  if (metric === 'cash') return entry.type === 'daily_closing';
  if (metric === 'purchasePaid') return entry.payload?.paidNow > 0;
  if (metric === 'purchaseCredit') return entry.payload?.total > entry.payload?.paidNow;
  return true;
};

function Cards({ items, currency, onPick }) {
  return <div className="ac-kpis">{items.map(({ label, value, metric, note }) => (
    <button className="ac-kpi" type="button" key={label} onClick={() => onPick(metric)}>
      <span>{label}</span><strong className="ac-money">{formatMoney(value, currency)}</strong>{note && <small>{note}</small>}
    </button>
  ))}</div>;
}

function detailText(entry, section, currency) {
  if (section === 'purchases') {
    const paid = entry.payload?.paidNow || 0;
    const debt = Math.round(((entry.payload?.total || 0) - paid) * 100) / 100;
    return `الإجمالي ${formatMoney(entry.amount, entry.currency)} • مدفوع ${formatMoney(paid, entry.currency)} • دين ${formatMoney(debt, entry.currency)}`;
  }
  if (section === 'treasury') return entry.matchingEffects.filter((effect) => effect.currency === currency)
    .map((effect) => `${effect.amount > 0 ? '+' : ''}${formatMoney(effect.amount, currency)}`).join(' • ');
  if (entry.currency) return formatMoney(entry.amount, entry.currency);
  return formatMoney(entry.payload?.closing?.[currency]?.sales || 0, currency);
}

export default function Summaries({ section }) {
  const navigate = useNavigate();
  const [period, setPeriod] = useState('month');
  const [custom, setCustom] = useState({ from: monthStart(), to: todayLocal() });
  const [currency, setCurrency] = useState('USD');
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState(null);
  const [openId, setOpenId] = useState(null);
  const range = rangeFor(period, custom);
  const validRange = Boolean(range.from && range.to && range.from <= range.to);
  const { data, loading, error } = useAccountingData(validRange ? `/summaries/${section}` : null, range);
  const report = data?.report;
  const view = report?.byCurrency[currency];
  const searchTerm = search.trim().toLocaleLowerCase('ar');
  const series = useMemo(() => new Map((view?.series || []).map((day) => [day.key, day])), [view]);
  const allDays = (data?.days || []).map((day) => ({
    ...day,
    entries: day.entries.filter((entry) => (
      entry.currency === currency
      || entry.matchingEffects.some((effect) => effect.currency === currency)
      || (entry.type === 'daily_closing' && day.entries.some((item) => item.type === 'customer_debt' && item.currency === currency))
    )),
  })).filter((day) => day.entries.length);
  const days = allDays.filter((day) => day.entries.some((entry) => `${entry.summary} ${entry.note || ''} ${entry.party?.name || ''}`.toLocaleLowerCase('ar').includes(searchTerm)));
  const customers = useMemo(() => {
    const result = new Map();
    ['USD', 'LBP'].forEach((code) => report?.byCurrency[code].customers.outstanding.forEach((item) => {
      if (!result.has(item.id)) result.set(item.id, { id: item.id, name: item.label, balance: { USD: 0, LBP: 0 } });
      result.get(item.id).balance[code] = item.total;
    }));
    return [...result.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [report]);
  const customerTotal = Object.fromEntries(['USD', 'LBP'].map((code) => [code,
    customers.reduce((sum, item) => sum + Math.round(item.balance[code] * (code === 'USD' ? 100 : 1)), 0) / (code === 'USD' ? 100 : 1),
  ]));
  const selectedDays = selection?.date ? allDays.filter((day) => day.date === selection.date) : allDays;
  const selectedEntries = selectedDays.flatMap((day) => day.entries.filter((entry) => matchesMetric(entry, selection?.metric))
    .map((entry) => ({ ...entry, day: day.date })));
  const openMetric = (metric) => {
    if (metric === 'balance') navigate(`/admin/accounts/${section}/manage`);
    else setSelection({ metric });
  };
  const metrics = section === 'purchases' ? [
    { label: 'إجمالي المشتريات', value: view?.purchases.total },
    { label: 'المدفوع عند الشراء', value: view?.purchases.paidAtPurchase, metric: 'purchasePaid' },
    { label: 'المسجل ديناً عند الشراء', value: view?.purchases.onCredit, metric: 'purchaseCredit' },
  ] : section === 'sales' ? [
    { label: 'إجمالي المبيعات', value: view?.totals.sales },
    { label: 'مبيعات نقدية', value: view?.cashSales, metric: 'cash' },
    { label: 'مبيعات بالدين', value: view?.totals.creditSales, metric: 'credit' },
  ] : section === 'treasury' ? [
    { label: 'الوارد', value: view?.cash.treasuryIn, metric: 'in' },
    { label: 'الصادر', value: view?.cash.treasuryOut, metric: 'out' },
    { label: 'الرصيد بنهاية الفترة', value: view?.cash.treasuryClosing, metric: 'balance', note: 'يشمل الحركات السابقة' },
  ] : [
    { label: 'المبالغ المعطاة للمؤجّر', value: data?.landlordTotals[currency].given, metric: 'given' },
    { label: 'الإيجار المستحق', value: data?.landlordTotals[currency].rentAccrued, metric: 'rentAccrued' },
    { label: 'الإيجار المدفوع نقداً', value: data?.landlordTotals[currency].rentPaid, metric: 'rentPaid' },
    { label: 'مقاصة الإيجار', value: data?.landlordTotals[currency].rentOffset, metric: 'rentOffset' },
    { label: 'فواتير الكهرباء', value: data?.landlordTotals[currency].electricityTotal, metric: 'electricityTotal' },
    { label: 'حصة المؤجّر من الكهرباء', value: data?.landlordTotals[currency].electricityShare, metric: 'electricityShare', note: 'حسب نسبة الفاتورة المسجلة' },
    { label: 'الصافي بنهاية الفترة', value: view?.landlord.closing, metric: 'balance', note: 'موجب لنا، سالب علينا' },
    { label: 'لنا بنهاية الفترة', value: data?.landlordOwed[currency].owesUs, metric: 'balance', note: 'قبل المقاصة بين الأرصدة' },
    { label: 'علينا بنهاية الفترة', value: data?.landlordOwed[currency].weOwe, metric: 'balance', note: 'قبل المقاصة بين الأرصدة' },
  ];

  return (
    <div className="ac-page">
      <PageTitle title={TITLES[section]} subtitle="ملخص واضح للحركات والأرصدة" />
      <div className="ac-filters">{PERIODS.map(([id, label]) => <Chip key={id} active={period === id} onClick={() => setPeriod(id)}>{label}</Chip>)}</div>
      {period === 'custom' && <div className="ac-date-range">
        <label>من<input type="date" value={custom.from} onChange={(event) => setCustom({ ...custom, from: event.target.value })} /></label>
        <label>إلى<input type="date" value={custom.to} onChange={(event) => setCustom({ ...custom, to: event.target.value })} /></label>
      </div>}
      <p className="ac-hint">من <bdi dir="ltr">{range.from}</bdi> إلى <bdi dir="ltr">{range.to}</bdi> {period === 'week' && '• يبدأ الأسبوع يوم الاثنين'}</p>
      {!validRange && <Alert tone="error">اختر تاريخ بداية ونهاية صحيحين.</Alert>}
      {validRange && <DataState loading={loading} error={error}>
        {data && <>
          {section !== 'customers' && <div className="ac-filters">{['USD', 'LBP'].map((code) => <Chip key={code} active={currency === code} onClick={() => { setCurrency(code); setSelection(null); }}>{CURRENCY_LABEL[code]}</Chip>)}</div>}
          {section === 'customers' ? <>
            <section className="ac-balance primary ac-balance-static"><span>إجمالي الديون المستحقة في نهاية الفترة</span><MoneyPair money={customerTotal} showZero /></section>
            <p className="ac-hint">الأرصدة حتى تاريخ نهاية الفترة، وتشمل الديون السابقة التي لم تُسدّد بعد.</p>
            <label className="ac-summary-search">بحث عن زبون<input className="ac-text" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="اسم الزبون" /></label>
            <div className="ac-card">{customers.filter((item) => item.name.toLocaleLowerCase('ar').includes(searchTerm)).map((item) => (
              <button type="button" className="ac-list-row ac-list-button" key={item.id} onClick={() => navigate(`/admin/accounts/parties/${item.id}`)}><strong>{item.name}</strong><MoneyPair money={item.balance} /></button>
            ))}{!customers.filter((item) => item.name.toLocaleLowerCase('ar').includes(searchTerm)).length && <p className="ac-state">لا توجد ديون مطابقة.</p>}</div>
          </> : <>
            {section === 'landlord' && <section className="ac-balance primary ac-balance-static"><span>الصافي الحالي • موجب لنا، سالب علينا</span><MoneyPair money={Object.fromEntries(['USD', 'LBP'].map((code) => [code, data.currentLandlordBalance?.[code]?.net || 0]))} showZero /></section>}
            <Cards items={metrics} currency={currency} onPick={openMetric} />
            {section === 'sales' && <>
              <p className="ac-hint">المبيعات تُحتسب عند إقفال اليوم. تحصيل الديون ليس مبيعات جديدة.</p>
              {report.unclosedDays.length > 0 && <Alert>توجد {report.unclosedDays.length} أيام غير مقفلة؛ لا تدخل مبيعاتها في الملخص.</Alert>}
              <section className="ac-card ac-summary-trend"><strong>اتجاه المبيعات اليومية</strong><Sparkline values={view.series.map((day) => day.sales)} /><small>الفترة السابقة: {formatMoney(report.previous.byCurrency[currency].sales, currency)}</small></section>
            </>}
            {section === 'purchases' && <p className="ac-hint">تسديد ديون الموردين لا يُحسب مشتريات جديدة.</p>}
            {section === 'landlord' && <p className="ac-hint">الكهرباء تُحتسب في شهر الفاتورة، والرصيد يُحسب حتى نهاية الفترة. التسويات ليست مبيعات.</p>}
            {(section === 'treasury' || section === 'landlord') && <button type="button" className="ac-link" onClick={() => navigate(`/admin/accounts/${section}/manage`)}>الإعدادات وكشف الحساب الكامل</button>}
            <label className="ac-summary-search">بحث في الحركات<input className="ac-text" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="الاسم أو السبب" /></label>
            <section className="ac-section"><h2>الحركة اليومية</h2>
              <div className="ac-card">{days.map((day) => {
                const point = series.get(day.date);
                return <button type="button" className="ac-summary-day" key={day.date} onClick={() => setSelection({ date: day.date })}>
                  <span><strong>{dateLabel(day.date)}</strong><small><bdi dir="ltr">{day.date}</bdi> • {day.entries.length} {section === 'purchases' ? 'عملية شراء' : 'حركة'}</small></span>
                  <span className="ac-summary-values">
                    {section === 'purchases' && <b>{formatMoney(point?.purchases || 0, currency)}</b>}
                    {section === 'sales' && <><b>{formatMoney(point?.sales || 0, currency)}</b><small>نقدي {formatMoney(point?.cashSales || 0, currency)} • دين {formatMoney(point?.creditSales || 0, currency)}</small></>}
                    {section === 'treasury' && <><b>وارد {formatMoney(point?.treasuryIn || 0, currency)} • صادر {formatMoney(point?.treasuryOut || 0, currency)}</b><small>الرصيد {formatMoney(point?.treasuryBalance || 0, currency)}</small></>}
                    {section === 'landlord' && <><b>المعطى {formatMoney(day.entries.filter((entry) => entry.type === 'landlord_take').reduce((sum, entry) => sum + entry.amount, 0), currency)}</b><small>الصافي {formatMoney(point?.landlordBalance || 0, currency)} • {day.entries.map((entry) => entry.summary).join(' • ')}</small></>}
                  </span>
                </button>;
              })}{!days.length && <p className="ac-state">لا توجد حركات مطابقة في الفترة.</p>}</div>
            </section>
          </>}
        </>}
      </DataState>}
      <Sheet open={Boolean(selection)} onClose={() => setSelection(null)} title={selection?.date ? dateLabel(selection.date) : 'تفاصيل الفترة'}>
        {selectedEntries.map((entry, index) => <button type="button" className="ac-list-row ac-list-button ac-summary-detail" key={`${entry.id}-${entry.day}-${index}`} onClick={() => { setSelection(null); setOpenId(entry.id); }}>
          <span><strong>{entry.summary}</strong><small>{dateLabel(entry.day)}{entry.note ? ` • ${entry.note}` : ''}</small></span><b className="ac-money">{detailText(entry, section, currency)}</b>
        </button>)}
        {!selectedEntries.length && <p className="ac-state">لا توجد حركات مطابقة.</p>}
      </Sheet>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
