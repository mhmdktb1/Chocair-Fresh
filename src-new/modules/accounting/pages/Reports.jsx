import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Calendar, Layers } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BarChart, HBars, Legend, LineChart } from '../components/charts';
import { Collapsible } from '../components/Collapsible';
import InfoTip from '../components/InfoTip';
import { Alert, Chip, DataState, PageTitle, Segmented, Sheet } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { COLORS } from '../utils/chart';
import { CURRENCY_LABEL, addDays, dateLabel, formatMoney, monthStart, previousMonth, todayLocal } from '../utils/format';
import { OPERATIONS } from '../utils/operationTypes';

const PERIODS = [
  { id: 'month', label: 'هذا الشهر' },
  { id: 'last', label: 'الشهر الماضي' },
  { id: 'year', label: 'هذه السنة' },
  { id: 'lastYear', label: 'السنة الماضية' },
  { id: 'days30', label: 'آخر 30 يوم' },
  { id: 'custom', label: 'فترة مخصصة' },
];

const GROUPS = [
  { value: 'auto', label: 'تلقائي' },
  { value: 'day', label: 'يومي' },
  { value: 'week', label: 'أسبوعي' },
  { value: 'month', label: 'شهري' },
];

const periodRange = (period, custom, interval) => {
  const today = todayLocal();
  const year = today.slice(0, 4);
  if (period === 'interval' && interval) return interval;
  if (period === 'last') return previousMonth(today);
  if (period === 'year') return { from: `${year}-01-01`, to: today };
  if (period === 'lastYear') return { from: `${Number(year) - 1}-01-01`, to: `${Number(year) - 1}-12-31` };
  if (period === 'days30') return { from: addDays(today, -29), to: today };
  if (period === 'custom') return custom;
  return { from: monthStart(today), to: today };
};

const percent = (value) => (value === null || value === undefined ? '—' : `${(value * 100).toFixed(1)}%`);

function Delta({ current, previous, inverse = false }) {
  if (previous === undefined || previous === null || previous === 0) return null;
  const change = (current - previous) / Math.abs(previous);
  const good = inverse ? change <= 0 : change >= 0;
  return (
    <small className={`ac-delta ${good ? 'is-up' : 'is-down'}`}>
      {change >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
      {Math.abs(change * 100).toFixed(0)}%
    </small>
  );
}

function Kpi({ label, value, currency, previous, inverse, tone, onClick, sub }) {
  return (
    <button type="button" className={`ac-kpi ${tone || ''}`} onClick={onClick}>
      <span>{label}</span>
      <strong className="ac-money">{formatMoney(value, currency)}</strong>
      <span className="ac-kpi-foot">{sub || <>&nbsp;</>}<Delta current={value} previous={previous} inverse={inverse} /></span>
    </button>
  );
}

function Row({ label, value, currency, strong, onClick, note }) {
  const content = (
    <>
      <span>{label}{note && <small className="ac-row-note"> {note}</small>}</span>
      <b className="ac-money">{formatMoney(value, currency)}</b>
    </>
  );
  return onClick
    ? <button type="button" className={`ac-list-row ac-list-button ${strong ? 'is-strong' : ''}`} onClick={onClick}>{content}</button>
    : <div className={`ac-list-row ${strong ? 'is-strong' : ''}`}>{content}</div>;
}

function ProfitCard({ profit, currency, from, to, onStocktake }) {
  const { estimate, adjusted } = profit;
  return (
    <section className="ac-card ac-profit">
      <header>
        <h2>هل نربح؟</h2>
        <InfoTip title="كيف يُحسب الربح؟">
          {'التقدير التشغيلي: المبيعات − المشتريات − المصاريف. يعتبر كل ما اشتريناه في الفترة تكلفة بضاعة مباعة، وهذا غير دقيق لأن جزءاً من المشتريات قد يبقى في المخزون.\n\nالربح المعدّل بالجرد: يستخدم قيمة المخزون في أول الفترة وآخرها: تكلفة البضاعة المباعة = مخزون أول + مشتريات − مخزون آخر. يظهر فقط عند وجود جردين يطابقان بداية الفترة ونهايتها، ولا نخمّن أي قيمة مخزون.\n\nمسحوبات المالكين وقروض المؤجّر ليست مصاريف.'}
        </InfoTip>
      </header>
      <div className="ac-profit-block">
        <div className="ac-profit-title"><b>تقدير تشغيلي</b><span className="ac-badge is-est">تقدير</span></div>
        {estimate.supported ? (
          <>
            <Row label="الإيرادات (المبيعات)" value={estimate.revenue} currency={currency} />
            <Row label="التكلفة التقديرية (المشتريات)" value={-estimate.cogs} currency={currency} />
            <Row label="مصاريف التشغيل (إيجار، كهرباء، رواتب...)" value={-estimate.opex} currency={currency} />
            <Row label="النتيجة التقديرية" value={estimate.profit} currency={currency} strong note={estimate.margin !== null ? `هامش ${percent(estimate.margin)}` : ''} />
          </>
        ) : <p className="ac-hint">لا توجد مبيعات أو مشتريات في هذه الفترة.</p>}
      </div>
      <div className={`ac-profit-block ${adjusted.available ? '' : 'is-off'}`}>
        <div className="ac-profit-title"><b>الربح المعدّل بالجرد</b><span className={`ac-badge ${adjusted.available ? 'is-ok' : 'is-off'}`}>{adjusted.available ? 'مبني على الجرد' : 'غير متاح'}</span></div>
        {adjusted.available ? (
          <>
            <Row label="مخزون أول الفترة" value={adjusted.openingInventory} currency={currency} />
            <Row label="+ المشتريات" value={estimate.cogs} currency={currency} />
            <Row label="− مخزون آخر الفترة" value={adjusted.closingInventory} currency={currency} />
            <Row label="تكلفة البضاعة المباعة" value={adjusted.cogs} currency={currency} />
            <Row label="الربح بعد التكلفة الفعلية والمصاريف" value={adjusted.profit} currency={currency} strong note={adjusted.margin !== null ? `هامش ${percent(adjusted.margin)}` : ''} />
          </>
        ) : (
          <>
            <p className="ac-hint">
              لحساب الربح الفعلي نحتاج جرد مخزون في <bdi dir="ltr">{adjusted.needed.openingDate}</bdi> {adjusted.haveOpening ? '(موجود ✓)' : '(غير موجود)'}
              {' '}وجرداً في <bdi dir="ltr">{adjusted.needed.closingDate}</bdi> {adjusted.haveClosing ? '(موجود ✓)' : '(غير موجود)'}.
              {adjusted.latest ? <> آخر جرد مسجّل: <bdi dir="ltr">{adjusted.latest}</bdi>.</> : ' لم يُسجَّل أي جرد بعد.'}
            </p>
            <button type="button" className="ac-btn" onClick={onStocktake}>تسجيل جرد</button>
          </>
        )}
      </div>
      <small className="ac-hint">الفترة: <bdi dir="ltr">{from}</bdi> → <bdi dir="ltr">{to}</bdi></small>
    </section>
  );
}

export default function Reports() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState('month');
  const [custom, setCustom] = useState({ from: monthStart(), to: todayLocal() });
  const [interval, setInterval_] = useState(null);
  const [group, setGroup] = useState('auto');
  const [compare, setCompare] = useState(false);
  const [currency, setCurrency] = useState('USD');
  const [sheet, setSheet] = useState(false);
  const range = periodRange(period, custom, interval);
  const { data, loading, error } = useAccountingData('/analytics', { ...range, group, ...(compare ? { compare: '1' } : {}) });

  const view = data?.byCurrency?.[currency];
  const prev = data?.previous?.byCurrency?.[currency];
  const hasLbp = Boolean(data?.byCurrency?.LBP?.hasData);
  const rangeQuery = `from=${range.from}&to=${range.to}`;
  const go = (extra) => () => navigate(`/admin/accounts/history?${rangeQuery}${extra ? `&${extra}` : ''}`);
  const series = view?.series || [];
  const groupName = data?.range?.group;

  const intervals = useMemo(() => [...(data?.stocktakeIntervals || [])].reverse(), [data]);

  return (
    <div className="ac-page">
      <PageTitle title="التقارير" action={<InfoTip title="كيف تُحسب الأرقام؟">{'المبيعات تُحسب عند إقفال كل يوم: (المعدود بعد العهدة) + (المدفوع من الصندوق) + (ديون الزبائن الجديدة) − (مبالغ دخلت الصندوق وليست مبيعات).\n\nتحصيل الديون وتسديد الموردين لا يُحتسبان مبيعات أو مشتريات جديدة.\n\nكل رقم يمكن الضغط عليه لعرض العمليات التي كوّنته.'}</InfoTip>} />

      <div className="ac-filters">
        {PERIODS.map((item) => <Chip key={item.id} active={period === item.id} onClick={() => setPeriod(item.id)}>{item.label}</Chip>)}
        <Chip active={period === 'interval'} onClick={() => setSheet(true)}><Layers size={14} /> بين جردين</Chip>
      </div>
      {period === 'custom' && (
        <div className="ac-date-range">
          <label>من<input type="date" value={custom.from} max={custom.to} onChange={(event) => event.target.value && setCustom({ ...custom, from: event.target.value })} /></label>
          <label>إلى<input type="date" value={custom.to} min={custom.from} max={todayLocal()} onChange={(event) => event.target.value && setCustom({ ...custom, to: event.target.value })} /></label>
        </div>
      )}
      <div className="ac-report-bar">
        <span className="ac-range"><Calendar size={14} /> <bdi dir="ltr">{range.from}</bdi> ← <bdi dir="ltr">{range.to}</bdi></span>
        <Chip active={compare} onClick={() => setCompare((value) => !value)}>قارن بالفترة السابقة</Chip>
        {hasLbp && ['USD', 'LBP'].map((code) => <Chip key={code} active={currency === code} onClick={() => setCurrency(code)}>{CURRENCY_LABEL[code]}</Chip>)}
      </div>

      <DataState loading={loading && !data} error={error}>
        {view && (
          <>
            {data.unclosedDays.length > 0 && (
              <Alert>
                {data.unclosedDays.length} يوم فيه حركات من الصندوق ولم يُقفل، ولا تدخل مبيعاتها في الأرقام:{' '}
                {data.unclosedDays.slice(0, 5).map((day) => <button type="button" className="ac-link" key={day} onClick={() => navigate(`/admin/accounts/new/daily_closing?date=${day}`)}><bdi dir="ltr">{day}</bdi></button>)}
              </Alert>
            )}

            <div className="ac-kpis">
              <Kpi label="المبيعات" value={view.totals.sales} currency={currency} previous={prev?.sales} tone="is-sales" onClick={go('type=daily_closing')} sub={<>نقدي <bdi dir="ltr">{formatMoney(view.cashSales, currency)}</bdi></>} />
              <Kpi label="المشتريات" value={view.purchases.total} currency={currency} previous={prev?.purchases} tone="is-purchases" onClick={go('type=purchase')} sub={<>دين <bdi dir="ltr">{formatMoney(view.purchases.onCredit, currency)}</bdi></>} />
              <Kpi label="مصاريف التشغيل" value={view.expenses.totalOperating} currency={currency} previous={prev?.expenses} inverse tone="is-expenses" onClick={go('ledger=expenses')} sub="بدون المسحوبات" />
              <Kpi label="النتيجة التقديرية" value={view.profit.estimate.profit} currency={currency} previous={prev?.profit} tone={view.profit.estimate.profit >= 0 ? 'is-profit' : 'is-loss'} sub={view.profit.estimate.margin !== null ? <>هامش <bdi dir="ltr">{percent(view.profit.estimate.margin)}</bdi></> : 'تقدير'} />
            </div>

            <ProfitCard profit={view.profit} currency={currency} from={range.from} to={range.to} onStocktake={() => navigate('/admin/accounts/new/stocktake')} />

            <section className="ac-section">
              <div className="ac-section-head">
                <h2>الرسوم البيانية</h2>
                <Segmented className="ac-mini-seg" value={group} onChange={setGroup} options={GROUPS} />
              </div>

              <Collapsible title="اتجاه المبيعات" summary={formatMoney(view.totals.sales, currency)} defaultOpen>
                <Legend items={[{ key: 'cashSales', label: 'نقدي', color: COLORS.cash }, { key: 'creditSales', label: 'بالدين', color: COLORS.credit }]} />
                <BarChart series={series} group={groupName} currency={currency} stacked keys={[{ key: 'cashSales', label: 'نقدي', color: COLORS.cash }, { key: 'creditSales', label: 'بالدين', color: COLORS.credit }]} />
              </Collapsible>

              <Collapsible title="الإيرادات مقابل التكاليف" defaultOpen>
                <Legend items={[{ key: 'sales', label: 'مبيعات', color: COLORS.sales }, { key: 'purchases', label: 'مشتريات', color: COLORS.purchases }, { key: 'expenses', label: 'مصاريف', color: COLORS.expenses }]} />
                <BarChart series={series} group={groupName} currency={currency} keys={[{ key: 'sales', label: 'مبيعات', color: COLORS.sales }, { key: 'purchases', label: 'مشتريات', color: COLORS.purchases }, { key: 'expenses', label: 'مصاريف', color: COLORS.expenses }]} />
              </Collapsible>

              <Collapsible title="اتجاه النتيجة التقديرية" summary={formatMoney(view.profit.estimate.profit, currency)}>
                <p className="ac-hint">مبيعات − مشتريات − مصاريف لكل فترة (تقدير، وليس الربح المعدّل بالجرد).</p>
                <LineChart series={series} group={groupName} currency={currency} area keys={[{ key: 'profit', label: 'النتيجة', color: COLORS.profit }]} />
              </Collapsible>

              <Collapsible title="حركة النقد في الخزنة" summary={formatMoney(view.cash.treasuryClosing, currency)}>
                <Legend items={[{ key: 'treasuryIn', label: 'داخل', color: COLORS.sales }, { key: 'treasuryOut', label: 'خارج', color: COLORS.expenses }]} />
                <BarChart series={series} group={groupName} currency={currency} keys={[{ key: 'treasuryIn', label: 'داخل', color: COLORS.sales }, { key: 'treasuryOut', label: 'خارج', color: COLORS.expenses }]} />
                <h3 className="ac-subtitle">رصيد الخزنة</h3>
                <LineChart series={series} group={groupName} currency={currency} area keys={[{ key: 'treasuryBalance', label: 'الرصيد', color: COLORS.balance }]} />
              </Collapsible>

              <Collapsible title="رصيد المؤجّر عبر الزمن" summary={formatMoney(view.landlord.closing, currency)}>
                <p className="ac-hint">موجب: المؤجّر مدين لنا. سالب: نحن ندين له.</p>
                <LineChart series={series} group={groupName} currency={currency} keys={[{ key: 'landlordBalance', label: 'الرصيد', color: COLORS.profit }]} />
              </Collapsible>
            </section>

            <section className="ac-section">
              <h2>التفاصيل</h2>

              <Collapsible title="المبيعات والتحصيل" summary={formatMoney(view.totals.sales, currency)}>
                <Row label="إجمالي المبيعات" value={view.totals.sales} currency={currency} strong onClick={go('type=daily_closing')} />
                <Row label="مبيعات نقدية" value={view.cashSales} currency={currency} />
                <Row label="مبيعات بالدين" value={view.totals.creditSales} currency={currency} onClick={go('type=customer_debt')} />
                <Row label="تحصيل ديون الزبائن" value={view.customers.collections} currency={currency} onClick={go('type=customer_payment')} note="ليست مبيعات جديدة" />
                {view.unclosedCredit > 0 && <p className="ac-hint">ديون بقيمة {formatMoney(view.unclosedCredit, currency)} في أيام لم تُقفل بعد.</p>}
                {view.customers.outstanding.length > 0 && (
                  <>
                    <h3 className="ac-subtitle">ديون الزبائن في نهاية الفترة</h3>
                    <HBars rows={view.customers.outstanding.map((row) => ({ key: row.id, label: row.label, total: row.total }))} currency={currency} color={COLORS.balance} onPick={(row) => navigate(`/admin/accounts/parties/${row.key}`)} />
                  </>
                )}
              </Collapsible>

              <Collapsible title="المشتريات" summary={formatMoney(view.purchases.total, currency)}>
                <Row label="إجمالي المشتريات" value={view.purchases.total} currency={currency} strong onClick={go('type=purchase')} />
                <Row label="مدفوعة عند الشراء" value={view.purchases.paidAtPurchase} currency={currency} />
                <Row label="من الصندوق اليومي" value={view.purchases.paidFromRegister} currency={currency} onClick={go('type=purchase&source=register')} />
                <Row label="من الخزنة" value={view.purchases.paidFromTreasury} currency={currency} onClick={go('type=purchase&source=treasury')} />
                <Row label="بالدين" value={view.purchases.onCredit} currency={currency} />
                <Row label="دفعات لديون سابقة" value={view.purchases.supplierPayments} currency={currency} onClick={go('type=supplier_payment')} note="ليست مشتريات جديدة" />
                {view.purchases.bySupplier.length > 0 && (
                  <>
                    <h3 className="ac-subtitle">حسب المورد</h3>
                    <HBars rows={view.purchases.bySupplier} currency={currency} color={COLORS.purchases} onPick={(row) => navigate(`/admin/accounts/history?${rangeQuery}&type=purchase&partyId=${row.key}`)} />
                  </>
                )}
                {view.purchases.outstanding.length > 0 && (
                  <>
                    <h3 className="ac-subtitle">ديون الموردين في نهاية الفترة</h3>
                    <HBars rows={view.purchases.outstanding.map((row) => ({ key: row.id, label: row.label, total: row.total }))} currency={currency} color={COLORS.balance} onPick={(row) => navigate(`/admin/accounts/parties/${row.key}`)} />
                  </>
                )}
              </Collapsible>

              <Collapsible title="المصاريف" summary={formatMoney(view.expenses.totalOperating, currency)}>
                <Row label="مصاريف التشغيل (بدون الرواتب)" value={view.expenses.operating} currency={currency} onClick={go('ledger=expenses')} />
                <Row label="الرواتب المستحقة" value={view.expenses.salariesAccrued} currency={currency} />
                <Row label="إجمالي مصاريف التشغيل" value={view.expenses.totalOperating} currency={currency} strong />
                <Row label="رواتب مدفوعة فعلياً" value={view.expenses.salariesPaid} currency={currency} onClick={go('type=employee_payment')} />
                {view.expenses.byCategory.length > 0 && (
                  <>
                    <h3 className="ac-subtitle">حسب النوع</h3>
                    <HBars rows={view.expenses.byCategory} currency={currency} color={COLORS.expenses} onPick={(row) => navigate(`/admin/accounts/history?${rangeQuery}&ledger=expenses&category=${encodeURIComponent(row.key)}`)} />
                  </>
                )}
              </Collapsible>

              <Collapsible title="الخزنة والصندوق" summary={formatMoney(view.cash.treasuryClosing, currency)}>
                <Row label="رصيد الخزنة أول الفترة" value={view.cash.treasuryOpening} currency={currency} />
                <Row label="داخل الخزنة" value={view.cash.treasuryIn} currency={currency} onClick={go('ledger=treasury')} />
                <Row label="خارج الخزنة" value={-view.cash.treasuryOut} currency={currency} onClick={go('ledger=treasury')} />
                <Row label="رصيد الخزنة آخر الفترة" value={view.cash.treasuryClosing} currency={currency} strong />
                <Row label="مدفوعات من الصندوق اليومي" value={view.cash.registerPayouts} currency={currency} onClick={go('ledger=register_out')} />
                <Row label="مبالغ دخلت الصندوق (ليست مبيعات)" value={view.cash.registerReceipts} currency={currency} onClick={go('ledger=register_in')} />
                {view.cash.byType.length > 0 && (
                  <>
                    <h3 className="ac-subtitle">صافي حركة الخزنة حسب النوع</h3>
                    <HBars rows={view.cash.byType.map((row) => ({ ...row, label: OPERATIONS[row.key]?.label || row.label }))} currency={currency} color={COLORS.balance} />
                  </>
                )}
                <h3 className="ac-subtitle">مسحوبات المالكين <small>(ليست مصاريف)</small></h3>
                <Row label="إجمالي المسحوبات" value={view.cash.ownerWithdrawals} currency={currency} onClick={go('type=owner_withdrawal')} />
                {view.cash.byOwner.length > 0 && <HBars rows={view.cash.byOwner} currency={currency} color={COLORS.purchases} onPick={(row) => navigate(`/admin/accounts/history?${rangeQuery}&type=owner_withdrawal&partyId=${row.key}`)} />}
              </Collapsible>

              <Collapsible title="حساب المؤجّر" summary={formatMoney(view.landlord.closing, currency)}>
                <Row label="الرصيد أول الفترة" value={view.landlord.opening} currency={currency} />
                {view.landlord.byComponent.map((row) => <Row key={row.key} label={row.label} value={row.total} currency={currency} />)}
                <Row label="الرصيد آخر الفترة" value={view.landlord.closing} currency={currency} strong note={view.landlord.closing > 0 ? 'المؤجّر مدين لنا' : view.landlord.closing < 0 ? 'نحن ندين للمؤجّر' : 'متعادل'} />
                <button type="button" className="ac-btn ac-btn-block" onClick={() => navigate('/admin/accounts/landlord')}>فتح حساب المؤجّر</button>
              </Collapsible>

              {view.employees.length > 0 && (
                <Collapsible title="الموظفون" summary={`${view.employees.length}`}>
                  {view.employees.map((row) => (
                    <div className="ac-emp-row" key={row.id}>
                      <strong>{row.name}</strong>
                      <span>مستحق <b>{formatMoney(row.accrued, currency)}</b></span>
                      <span>مدفوع <b>{formatMoney(row.paid, currency)}</b></span>
                      <span>متبقٍ <b>{formatMoney(row.remaining, currency)}</b></span>
                    </div>
                  ))}
                </Collapsible>
              )}
            </section>
          </>
        )}
      </DataState>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="فترات الجرد">
        {intervals.length ? (
          <div className="ac-more">
            {intervals.map((item) => (
              <button type="button" key={item.to} className="ac-more-item" onClick={() => { setInterval_(item); setPeriod('interval'); setSheet(false); }}>
                <span><bdi dir="ltr">{item.from}</bdi> ← <bdi dir="ltr">{item.to}</bdi></span>
              </button>
            ))}
          </div>
        ) : <p className="ac-state">تظهر هنا الفترات بين كل جردين مسجّلين، لحساب الربح المعدّل بدقة. سجّل جردين على الأقل.</p>}
        {data?.latestStocktake && <p className="ac-hint">آخر جرد: {dateLabel(data.latestStocktake)}</p>}
      </Sheet>
    </div>
  );
}
