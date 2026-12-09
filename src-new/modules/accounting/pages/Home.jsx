import { createElement, useState } from 'react';
import { CalendarCheck, Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import OperationDetail from '../components/OperationDetail';
import { Alert, DataState, MoneyPair, OperationRow, PageTitle } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { dateLabel, formatMoney, hasMoney } from '../utils/format';
import { HOME_ACTIONS, OPERATIONS } from '../utils/operationTypes';

const MONTH_ROWS = [
  ['sales', 'المبيعات (الأيام المقفلة)'],
  ['purchases', 'المشتريات'],
  ['expenses', 'المصاريف'],
  ['salary_paid', 'الرواتب المدفوعة'],
  ['owner_withdrawn', 'مسحوبات المالكين'],
];

function BalanceCard({ title, money, note, onClick, tone = '' }) {
  return (
    <button type="button" className={`ac-balance ${tone}`} onClick={onClick}>
      <span>{title}</span>
      <MoneyPair money={money} showZero={tone === 'primary'} />
      {note && <small>{note}</small>}
    </button>
  );
}

function TodayCard({ data, navigate, onOpen }) {
  const { closing, payouts, newDebts } = data.register;
  if (closing) {
    const sales = { USD: closing.payload?.closing?.USD?.sales || 0, LBP: closing.payload?.closing?.LBP?.sales || 0 };
    return (
      <section className="ac-today is-closed">
        <div className="ac-today-head"><Lock size={20} /><h2>تم إقفال اليوم</h2></div>
        <div className="ac-today-sales"><span>مبيعات اليوم</span><MoneyPair money={sales} /></div>
        <button type="button" className="ac-btn" onClick={() => onOpen(closing.id)}>عرض تفاصيل الإقفال</button>
      </section>
    );
  }
  return (
    <section className="ac-today">
      <div className="ac-today-head"><CalendarCheck size={20} /><h2>اليوم لم يُقفل بعد</h2></div>
      <div className="ac-today-rows">
        <div><span>مدفوع من الصندوق اليومي</span>{hasMoney(payouts) ? <MoneyPair money={payouts} /> : <b>—</b>}</div>
        <div><span>ديون زبائن جديدة</span>{hasMoney(newDebts) ? <MoneyPair money={newDebts} /> : <b>—</b>}</div>
      </div>
      <button type="button" className="ac-btn ac-btn-primary ac-btn-block" onClick={() => navigate('/admin/accounts/new/daily_closing')}>إقفال اليوم وعدّ الصندوق</button>
    </section>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { data, loading, error } = useAccountingData('/overview');
  const [openId, setOpenId] = useState(null);

  return (
    <div className="ac-page">
      <PageTitle title="الرئيسية" subtitle={data ? <>{dateLabel(data.today)} • <bdi dir="ltr">{data.today}</bdi></> : ''} />
      <DataState loading={loading && !data} error={error}>
        {data && (
          <>
            {data.warnings.map((warning) => <Alert key={warning}>{warning}</Alert>)}
            {data.pendingDays.length > 0 && (
              <Alert>
                أيام فيها مبيعات أو مدفوعات من الصندوق ولم تُقفل:
                {' '}
                {data.pendingDays.map((day) => (
                  <button type="button" className="ac-link" key={day} onClick={() => navigate(`/admin/accounts/new/daily_closing?date=${day}`)}><bdi dir="ltr">{day}</bdi></button>
                ))}
              </Alert>
            )}
            <TodayCard data={data} navigate={navigate} onOpen={setOpenId} />

            <section className="ac-section">
              <h2>سجّل عملية</h2>
              <div className="ac-tiles ac-tiles-compact">
                {HOME_ACTIONS.map((type) => {
                  const meta = OPERATIONS[type];
                  return (
                    <button type="button" key={type} className={`ac-tile tone-${meta.tone}`} onClick={() => navigate(`/admin/accounts/new/${type}`)}>
                      <span className="ac-tile-icon">{createElement(meta.icon, { size: 22 })}</span>
                      <strong>{meta.label}</strong>
                    </button>
                  );
                })}
              </div>
              <button type="button" className="ac-link ac-link-block" onClick={() => navigate('/admin/accounts/new')}>كل العمليات</button>
            </section>

            <section className="ac-section">
              <h2>الأرصدة</h2>
              <div className="ac-balances">
                <BalanceCard tone="primary" title="الخزنة" money={data.treasury} onClick={() => navigate('/admin/accounts/treasury')} note={hasMoney(data.float) ? `العهدة في الصندوق: ${['USD', 'LBP'].filter((c) => data.float[c]).map((c) => formatMoney(data.float[c], c)).join(' + ')}` : ''} />
                <BalanceCard title="لنا عند الزبائن" money={data.customers.total} note={data.customers.count ? `${data.customers.count} زبون` : ''} onClick={() => navigate('/admin/accounts/parties?tab=customers')} />
                <BalanceCard title="علينا للموردين" money={data.suppliers.total} note={hasMoney(data.suppliers.wholesale) ? 'منها لأسواق الجملة' : ''} onClick={() => navigate('/admin/accounts/parties?tab=suppliers')} />
                <BalanceCard title="مستحق على المؤجّر" money={data.landlord} onClick={() => navigate('/admin/accounts/parties?tab=landlord')} />
                <BalanceCard title="رواتب متبقية" money={data.employees} onClick={() => navigate('/admin/accounts/parties?tab=employees')} />
              </div>
            </section>

            <section className="ac-section">
              <h2>هذا الشهر</h2>
              <div className="ac-card">
                {MONTH_ROWS.map(([ledger, label]) => (
                  <div className="ac-list-row" key={ledger}>
                    <span>{label}</span>
                    <MoneyPair money={{ USD: data.month.figures.USD[ledger] || 0, LBP: data.month.figures.LBP[ledger] || 0 }} />
                  </div>
                ))}
              </div>
            </section>

            {data.lastClosings.length > 0 && (
              <section className="ac-section">
                <h2>آخر مبيعات يومية</h2>
                <div className="ac-card">
                  {data.lastClosings.map((closing) => (
                    <button type="button" className="ac-list-row ac-list-button" key={closing.id} onClick={() => setOpenId(closing.id)}>
                      <span>{dateLabel(closing.date)}</span>
                      <MoneyPair money={closing.sales} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="ac-section">
              <div className="ac-section-head"><h2>آخر العمليات</h2><button type="button" className="ac-link" onClick={() => navigate('/admin/accounts/history')}>عرض الكل</button></div>
              <div className="ac-card ac-op-list">
                {data.recent.length ? data.recent.map((op) => <OperationRow key={op.id} op={op} onClick={() => setOpenId(op.id)} />) : <p className="ac-state">لا توجد عمليات بعد. ابدأ بتسجيل الرصيد الافتتاحي للخزنة من «كل العمليات».</p>}
              </div>
            </section>
          </>
        )}
      </DataState>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
