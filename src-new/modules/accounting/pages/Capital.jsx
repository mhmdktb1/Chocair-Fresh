import { useNavigate } from 'react-router-dom';
import { Collapsible } from '../components/Collapsible';
import InfoTip from '../components/InfoTip';
import { DataState, PageTitle } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { CURRENCY_LABEL, dateLabel, formatMoney } from '../utils/format';

const ROWS = [
  ['treasury', 'الخزنة'],
  ['receivables', 'ديون الزبائن'],
  ['landlord', 'رصيد المؤجّر (سالب = علينا له)'],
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
        action={(
          <>
            <InfoTip title="الجرد الدوري">{'راجع المخزون ورأس المال كل شهرين أو ثلاثة. يبقى رأس المال ثابتاً بين المراجعات وتُسوّى الفروقات عند الجرد.'}</InfoTip>
            <button type="button" className="ac-btn ac-btn-primary" onClick={() => navigate('/admin/accounts/new/stocktake')}>جرد جديد</button>
          </>
        )}
      />
      <DataState loading={loading && !data} error={error}>
        {data && (
          <>
            {['USD', 'LBP'].filter((currency) => Object.values(data.book[currency]).some(Boolean)).map((currency) => (
              <section key={currency} className="ac-section">
                <div className="ac-card">
                  <div className="ac-list-row is-strong"><span>رأس المال ({CURRENCY_LABEL[currency]})</span><b>{formatMoney(data.book[currency].capital, currency)}</b></div>
                </div>
                <Collapsible title="تفاصيل الحساب">
                  {ROWS.filter(([key]) => key !== 'capital').map(([key, label]) => (
                    <div className="ac-list-row" key={key}><span>{label}</span><b>{formatMoney(data.book[currency][key], currency)}</b></div>
                  ))}
                </Collapsible>
              </section>
            ))}
            <p className="ac-hint">{data.lastStocktakeDate ? <>آخر جرد: {dateLabel(data.lastStocktakeDate)} (<bdi dir="ltr">{data.lastStocktakeDate}</bdi>)</> : 'لم يُسجَّل جرد بعد.'}</p>
            {data.history.length > 0 && (
              <Collapsible title="سجل الجرد" summary={`${data.history.length}`}>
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
              </Collapsible>
            )}
          </>
        )}
      </DataState>
    </div>
  );
}
