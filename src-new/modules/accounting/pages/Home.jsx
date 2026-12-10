import { createElement, useState } from 'react';
import { Plus, TriangleAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Collapsible } from '../components/Collapsible';
import InfoTip from '../components/InfoTip';
import OperationDetail from '../components/OperationDetail';
import { Alert, DataState, MoneyPair, OperationRow, PageTitle, Sheet } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { dateLabel, formatMoney, hasMoney } from '../utils/format';
import { HOME_ACTIONS, OPERATIONS, SHORT_LABEL } from '../utils/operationTypes';

const MONTH_ROWS = [
  ['sales', 'المبيعات (الأيام المقفلة)'],
  ['purchases', 'المشتريات'],
  ['expenses', 'المصاريف'],
  ['salary_paid', 'الرواتب المدفوعة'],
  ['owner_withdrawn', 'مسحوبات المالكين'],
];

const floatText = (float) => ['USD', 'LBP'].filter((code) => float?.[code]).map((code) => formatMoney(float[code], code)).join(' + ');

function Pill({ label, money, onClick }) {
  return (
    <button type="button" className="ac-pill" onClick={onClick}>
      <MoneyPair money={money} />
      <small>{label}</small>
    </button>
  );
}

function TodayLine({ data, navigate, onOpen }) {
  const { closing, payouts, newDebts } = data.register;
  if (closing) {
    const sales = { USD: closing.payload?.closing?.USD?.sales || 0, LBP: closing.payload?.closing?.LBP?.sales || 0 };
    return (
      <section className="ac-today-line is-closed">
        <div className="ac-today-info"><strong>تم إقفال اليوم</strong><small>مبيعات اليوم</small></div>
        <MoneyPair money={sales} showZero={false} />
        <button type="button" className="ac-btn" onClick={() => onOpen(closing.id)}>التفاصيل</button>
      </section>
    );
  }
  const busy = hasMoney(payouts) || hasMoney(newDebts);
  return (
    <section className="ac-today-line">
      <div className="ac-today-info">
        <strong>اليوم لم يُقفل</strong>
        <small>{busy ? `من الصندوق ${hasMoney(payouts) ? floatText(payouts) : '—'} • ديون ${hasMoney(newDebts) ? floatText(newDebts) : '—'}` : 'لا حركات بعد'}</small>
      </div>
      <button type="button" className="ac-btn ac-btn-primary" onClick={() => navigate('/admin/accounts/new/daily_closing')}>إقفال</button>
    </section>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { data, loading, error } = useAccountingData('/overview');
  const [openId, setOpenId] = useState(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const alerts = data ? data.warnings.length + data.pendingDays.length : 0;

  return (
    <div className="ac-page">
      <PageTitle title="الرئيسية" subtitle={data ? <>{dateLabel(data.today)} • <bdi dir="ltr">{data.today}</bdi></> : ''} />
      <DataState loading={loading && !data} error={error}>
        {data && (
          <>
            {alerts > 0 && (
              <button type="button" className="ac-alert-chip" onClick={() => setAlertsOpen(true)}><TriangleAlert size={16} /> {alerts} تنبيه</button>
            )}

            <section className="ac-hero">
              <div className="ac-hero-top">
                <span>رصيد الخزنة</span>
                <InfoTip title="الخزنة والعهدة" label="شرح الخزنة">
                  {`الخزنة هي النقد المتراكم عندكم. تزيد بإيداع الصندوق اليومي وتحصيل الديون، وتنقص بالدفع منها.${hasMoney(data.float) ? `\n\nالعهدة الثابتة في الصندوق: ${floatText(data.float)} (ليست جزءاً من الخزنة).` : ''}`}
                </InfoTip>
              </div>
              <button type="button" className="ac-hero-value" onClick={() => navigate('/admin/accounts/treasury')}>
                <MoneyPair money={data.treasury} showZero />
              </button>
            </section>

            <TodayLine data={data} navigate={navigate} onOpen={setOpenId} />

            <section className="ac-actions" aria-label="عمليات سريعة">
              {HOME_ACTIONS.map((type) => {
                const meta = OPERATIONS[type];
                return (
                  <button type="button" key={type} className={`ac-action tone-${meta.tone}`} onClick={() => navigate(`/admin/accounts/new/${type}`)}>
                    <span className="ac-tile-icon">{createElement(meta.icon, { size: 24 })}</span>
                    <span>{SHORT_LABEL[type]}</span>
                  </button>
                );
              })}
              <button type="button" className="ac-action tone-slate" onClick={() => navigate('/admin/accounts/new')}>
                <span className="ac-tile-icon"><Plus size={24} /></span>
                <span>المزيد</span>
              </button>
            </section>

            <section className="ac-pills" aria-label="الأرصدة">
              <Pill label="لنا عند الزبائن" money={data.customers.total} onClick={() => navigate('/admin/accounts/parties?tab=customers')} />
              <Pill label="علينا للموردين" money={data.suppliers.total} onClick={() => navigate('/admin/accounts/parties?tab=suppliers')} />
              <Pill label="على المؤجّر" money={data.landlord} onClick={() => navigate('/admin/accounts/parties?tab=landlord')} />
              <Pill label="رواتب متبقية" money={data.employees} onClick={() => navigate('/admin/accounts/parties?tab=employees')} />
            </section>

            <section className="ac-section">
              <div className="ac-section-head"><h2>آخر العمليات</h2><button type="button" className="ac-link" onClick={() => navigate('/admin/accounts/history')}>الكل</button></div>
              <div className="ac-card ac-op-list ac-compact-list">
                {data.recent.slice(0, 3).map((op) => <OperationRow key={op.id} op={op} onClick={() => setOpenId(op.id)} />)}
                {!data.recent.length && <p className="ac-state">ابدأ بتسجيل الرصيد الافتتاحي من «المزيد».</p>}
              </div>
            </section>

            <Collapsible title="هذا الشهر">
              {MONTH_ROWS.map(([ledger, label]) => (
                <div className="ac-list-row" key={ledger}>
                  <span>{label}</span>
                  <MoneyPair money={{ USD: data.month.figures.USD[ledger] || 0, LBP: data.month.figures.LBP[ledger] || 0 }} />
                </div>
              ))}
            </Collapsible>
          </>
        )}
      </DataState>

      <Sheet open={alertsOpen} onClose={() => setAlertsOpen(false)} title="تنبيهات">
        {data?.warnings.map((warning) => <Alert key={warning}>{warning}</Alert>)}
        {data?.pendingDays.length > 0 && (
          <Alert>
            أيام فيها حركات من الصندوق ولم تُقفل. اضغط على اليوم لإقفاله:
            <div className="ac-chipbar">
              {data.pendingDays.map((day) => (
                <button type="button" className="ac-chip" key={day} onClick={() => { setAlertsOpen(false); navigate(`/admin/accounts/new/daily_closing?date=${day}`); }}><bdi dir="ltr">{day}</bdi></button>
              ))}
            </div>
          </Alert>
        )}
      </Sheet>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
