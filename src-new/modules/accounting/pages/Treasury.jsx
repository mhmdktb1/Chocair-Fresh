import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import OperationDetail from '../components/OperationDetail';
import { Chip, DataState, Isolated, MoneyPair, PageTitle } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { CURRENCY_LABEL, dateLabel, formatMoney } from '../utils/format';

export default function Treasury() {
  const navigate = useNavigate();
  const [currency, setCurrency] = useState('USD');
  const [limit, setLimit] = useState(60);
  const [openId, setOpenId] = useState(null);
  const { data, loading, error } = useAccountingData('/treasury', { limit: 500 });
  const lines = (data?.lines || []).filter((line) => line.currency === currency);

  return (
    <div className="ac-page">
      <PageTitle title="الخزنة" subtitle="الرصيد المتراكم: يزيد بإيداعات الصندوق وتحصيل الديون وينقص بالمدفوعات والمسحوبات" />
      <DataState loading={loading && !data} error={error}>
        {data && (
          <>
            <section className="ac-balance primary ac-balance-static">
              <span>رصيد الخزنة الآن</span>
              <MoneyPair money={data.balance} showZero />
            </section>
            <div className="ac-row-actions ac-wrap">
              <button type="button" className="ac-btn ac-btn-primary" onClick={() => navigate('/admin/accounts/new/treasury_other')}>إيداع / سحب آخر</button>
              <button type="button" className="ac-btn" onClick={() => navigate('/admin/accounts/new/stocktake')}>جرد الخزنة</button>
            </div>
            <div className="ac-filters">
              {['USD', 'LBP'].map((code) => <Chip key={code} active={currency === code} onClick={() => setCurrency(code)}>{CURRENCY_LABEL[code]}</Chip>)}
            </div>
            <DataState empty={!lines.length} emptyText="لا توجد حركات بهذه العملة">
              <div className="ac-card ac-statement">
                {lines.slice(0, limit).map((line, index) => (
                  <button type="button" key={`${line.opId}-${index}`} className="ac-statement-row" onClick={() => setOpenId(line.opId)}>
                    <span className="ac-statement-main"><strong><Isolated text={line.summary} /></strong><small>{dateLabel(line.date)}{line.note ? ` • ${line.note}` : ''}</small></span>
                    <span className={`ac-statement-amount ${line.amount > 0 ? 'is-up' : 'is-down'}`}>{line.amount > 0 ? '+' : ''}{formatMoney(line.amount, line.currency)}</span>
                    <span className="ac-statement-balance">{formatMoney(line.balance, line.currency)}</span>
                  </button>
                ))}
              </div>
              {lines.length > limit && <button type="button" className="ac-btn ac-btn-block" onClick={() => setLimit((value) => value + 60)}>عرض المزيد</button>}
            </DataState>
          </>
        )}
      </DataState>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
