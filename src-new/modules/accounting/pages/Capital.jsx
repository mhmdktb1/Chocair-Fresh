import { useNavigate } from 'react-router-dom';
import { DataState, PageTitle } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { CURRENCY_LABEL, dateLabel, formatMoney } from '../utils/format';

const ROWS = [
  ['treasury', 'الخزنة'],
  ['receivables', 'ديون الزبائن'],
  ['landlord', 'المستحق على المؤجّر'],
  ['inventory', 'المخزون (من آخر جرد)'],
  ['payables', 'ديون الموردين (تُخصم)'],
  ['capital', 'رأس المال الدفتري'],
];

export default function Capital() {
  const navigate = useNavigate();
  const { data, loading, error } = useAccountingData('/capital');

  return (
    <div className="ac-page">
      <PageTitle
        title="الجرد ورأس المال"
        subtitle="مراجعة دورية كل شهرين أو ثلاثة؛ يبقى رأس المال ثابتاً بينها وتُسوّى الفروقات عند الجرد"
        action={<button type="button" className="ac-btn ac-btn-primary" onClick={() => navigate('/admin/accounts/new/stocktake')}>جرد جديد</button>}
      />
      <DataState loading={loading && !data} error={error}>
        {data && (
          <>
            {['USD', 'LBP'].filter((currency) => Object.values(data.book[currency]).some(Boolean)).map((currency) => (
              <section key={currency} className="ac-section">
                <h2>الوضع الحالي ({CURRENCY_LABEL[currency]})</h2>
                <div className="ac-card">
                  {ROWS.map(([key, label]) => (
                    <div className={`ac-list-row ${key === 'capital' ? 'is-strong' : ''}`} key={key}><span>{label}</span><b>{formatMoney(data.book[currency][key], currency)}</b></div>
                  ))}
                </div>
              </section>
            ))}
            <p className="ac-hint">{data.lastStocktakeDate ? <>آخر جرد: {dateLabel(data.lastStocktakeDate)} (<bdi dir="ltr">{data.lastStocktakeDate}</bdi>). قيمة المخزون أعلاه من ذلك الجرد.</> : 'لم يُسجَّل جرد بعد. ابدأ بجرد جديد لتحديد قيمة المخزون.'}</p>
            {data.history.length > 0 && (
              <section className="ac-section">
                <h2>سجل الجرد</h2>
                <div className="ac-card">
                  {data.history.map((entry) => (
                    <div className="ac-stocktake" key={entry.id}>
                      <strong>{dateLabel(entry.date)} <small><bdi dir="ltr">{entry.date}</bdi></small></strong>
                      {['USD', 'LBP'].filter((currency) => entry.snapshot[currency] && Object.values(entry.snapshot[currency]).some(Boolean)).map((currency) => (
                        <div className="ac-list-row" key={currency}>
                          <span>رأس المال ({CURRENCY_LABEL[currency]})</span>
                          <b>
                            {formatMoney(entry.snapshot[currency].capital, currency)}
                            {entry.change[currency] !== null && <small className={entry.change[currency] >= 0 ? 'is-up' : 'is-down'}> ({entry.change[currency] >= 0 ? '+' : ''}{formatMoney(entry.change[currency], currency)})</small>}
                          </b>
                        </div>
                      ))}
                    </div>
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
