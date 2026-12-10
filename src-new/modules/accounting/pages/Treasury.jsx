import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Collapsible } from '../components/Collapsible';
import InfoTip from '../components/InfoTip';
import OperationDetail from '../components/OperationDetail';
import { Chip, DataState, Isolated, MoneyPair, PageTitle } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { CURRENCY_LABEL, dateLabel, formatMoney } from '../utils/format';

const monthTitle = (month) => new Date(`${month}-01T00:00:00`).toLocaleDateString('ar-LB', { month: 'long', year: 'numeric' });

export default function Treasury() {
  const navigate = useNavigate();
  const [currency, setCurrency] = useState('USD');
  const [openId, setOpenId] = useState(null);
  const { data, loading, error } = useAccountingData('/treasury', { limit: 500 });
  const lines = (data?.lines || []).filter((line) => line.currency === currency);
  const months = [...lines.reduce((map, line) => map.set(line.date.slice(0, 7), [...(map.get(line.date.slice(0, 7)) || []), line]), new Map())];

  return (
    <div className="ac-page">
      <PageTitle title="الخزنة" action={<InfoTip title="الخزنة">{'الرصيد المتراكم: يزيد بإيداعات الصندوق اليومي وتحصيل الديون، وينقص بالمدفوعات والمسحوبات.'}</InfoTip>} />
      <DataState loading={loading && !data} error={error}>
        {data && (
          <>
            <section className="ac-balance primary ac-balance-static">
              <span>رصيد الخزنة الآن</span>
              <MoneyPair money={data.balance} showZero />
            </section>
            <div className="ac-row-actions">
              <button type="button" className="ac-btn ac-btn-primary" onClick={() => navigate('/admin/accounts/new/treasury_other')}>إيداع / سحب</button>
              <button type="button" className="ac-btn" onClick={() => navigate('/admin/accounts/new/stocktake')}>جرد</button>
            </div>
            <div className="ac-filters">
              {['USD', 'LBP'].map((code) => <Chip key={code} active={currency === code} onClick={() => setCurrency(code)}>{CURRENCY_LABEL[code]}</Chip>)}
            </div>
            <DataState empty={!lines.length} emptyText="لا توجد حركات بهذه العملة">
              {months.map(([month, monthLines], index) => (
                <Collapsible key={`${currency}-${month}`} title={monthTitle(month)} summary={`${monthLines.length}`} defaultOpen={index === 0} className="is-flush">
                  <div className="ac-statement">
                    {monthLines.map((line, lineIndex) => (
                      <button type="button" key={`${line.opId}-${lineIndex}`} className="ac-statement-row" onClick={() => setOpenId(line.opId)}>
                        <span className="ac-statement-main"><strong><Isolated text={line.summary} /></strong><small>{dateLabel(line.date)}{line.note ? ` • ${line.note}` : ''}</small></span>
                        <span className={`ac-statement-amount ${line.amount > 0 ? 'is-up' : 'is-down'}`}>{line.amount > 0 ? '+' : ''}{formatMoney(line.amount, line.currency)}</span>
                        <span className="ac-statement-balance">{formatMoney(line.balance, line.currency)}</span>
                      </button>
                    ))}
                  </div>
                </Collapsible>
              ))}
            </DataState>
          </>
        )}
      </DataState>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
