import { useState } from 'react';
import { ArrowRight, Pencil } from 'lucide-react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import OperationDetail from '../components/OperationDetail';
import { Collapsible } from '../components/Collapsible';
import { DataState, Isolated, MoneyPair, Sheet } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { dateLabel, formatMoney } from '../utils/format';
import { PARTY_ACTIONS, PARTY_TYPE_LABEL } from '../utils/operationTypes';
import { PartyForm } from './Parties';

const BALANCE_TITLE = {
  wholesale: 'المستحق علينا',
  supplier: 'المستحق علينا',
  customer: 'المستحق لنا',
  landlord: 'المستحق لنا (على المؤجّر)',
  employee: 'الراتب المتبقي',
  owner: 'إجمالي المسحوبات',
};

export default function PartyDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, loading, error } = useAccountingData(`/parties/${id}/statement`);
  const parties = useAccountingData('/parties', { includeInactive: true });
  const [editing, setEditing] = useState(false);
  const [openId, setOpenId] = useState(null);
  const party = data?.party;
  const full = parties.data?.find((item) => item.id === id);
  const months = [...(data?.lines || []).reduce((map, line) => map.set(line.date.slice(0, 7), [...(map.get(line.date.slice(0, 7)) || []), line]), new Map())];
  const monthTitle = (month) => new Date(`${month}-01T00:00:00`).toLocaleDateString('ar-LB', { month: 'long', year: 'numeric' });

  if (party?.type === 'landlord') return <Navigate to="/admin/accounts/landlord" replace />;

  return (
    <div className="ac-page">
      <button type="button" className="ac-link ac-back" onClick={() => navigate('/admin/accounts/parties')}><ArrowRight size={16} /> الأطراف</button>
      <DataState loading={loading && !data} error={error}>
        {data && (
          <>
            <section className="ac-party-head">
              <div>
                <h1>{party.name}</h1>
                <small>{PARTY_TYPE_LABEL[party.type]}{party.phone ? ` • ${party.phone}` : ''}{party.active ? '' : ' • موقوف'}</small>
              </div>
              <button type="button" className="ac-icon-btn" onClick={() => setEditing(true)} aria-label="تعديل"><Pencil size={18} /></button>
            </section>
            <section className="ac-balance primary ac-balance-static">
              <span>{BALANCE_TITLE[party.type]}</span>
              <MoneyPair money={data.balance} showZero />
            </section>
            <div className="ac-row-actions">
              {PARTY_ACTIONS[party.type].map((action, index) => (
                <button type="button" key={action.type} className={`ac-btn ${index === 0 ? 'ac-btn-primary' : ''}`} onClick={() => navigate(`/admin/accounts/new/${action.type}?party=${party.id}`)}>{action.label}</button>
              ))}
            </div>
            <section className="ac-section">
              <h2>كشف الحساب</h2>
              {data.lines.length === 0 ? <p className="ac-state">لا توجد حركات لهذا الطرف بعد.</p> : months.map(([month, lines], index) => (
                <Collapsible key={month} title={monthTitle(month)} summary={`${lines.length}`} defaultOpen={index === 0} className="is-flush">
                  <div className="ac-statement">
                    {lines.map((line, lineIndex) => (
                      <button type="button" key={`${line.opId || line.date}-${lineIndex}`} className="ac-statement-row" disabled={!line.opId} onClick={() => line.opId && setOpenId(line.opId)}>
                        <span className="ac-statement-main"><strong><Isolated text={line.summary} /></strong><small>{dateLabel(line.date)}{line.note ? ` • ${line.note}` : ''}</small></span>
                        <span className={`ac-statement-amount ${line.amount > 0 ? 'is-up' : 'is-down'}`}>{line.amount > 0 ? '+' : ''}{formatMoney(line.amount, line.currency)}</span>
                        <span className="ac-statement-balance">{formatMoney(line.balance, line.currency)}</span>
                      </button>
                    ))}
                  </div>
                </Collapsible>
              ))}
            </section>
          </>
        )}
      </DataState>
      <Sheet open={editing} onClose={() => setEditing(false)} title="تعديل البيانات">
        {full && <PartyForm party={full} types={[full.type]} onDone={() => setEditing(false)} />}
      </Sheet>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
