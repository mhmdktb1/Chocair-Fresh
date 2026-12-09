import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Field, NoteField } from '../components/fields';
import { Alert, Chip, DataState, MoneyPair, PageTitle, Segmented, Sheet } from '../components/ui';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';
import { useAccountingData, useRefresh } from '../hooks/useAccountingData';
import { CURRENCY_OPTIONS, formatMoney, hasMoney } from '../utils/format';
import { PARTY_ACTIONS, PARTY_TABS, PARTY_TYPE_LABEL } from '../utils/operationTypes';

export function PartyForm({ party, types, onDone }) {
  const { refresh } = useRefresh();
  const [type, setType] = useState(party?.type || types[0]);
  const [name, setName] = useState(party?.name || '');
  const [phone, setPhone] = useState(party?.phone || '');
  const [salary, setSalary] = useState(party?.salary ? String(party.salary.monthlySalary) : '');
  const [salaryCurrency, setSalaryCurrency] = useState(party?.currency || 'USD');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const employee = type === 'employee';

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const body = { type, name, phone, ...(employee ? { monthlySalary: salary, salaryCurrency } : {}) };
      const { data } = party ? await accountingApi.patch(`/parties/${party.id}`, body) : await accountingApi.post('/parties', body);
      refresh();
      onDone(data);
    } catch (requestError) {
      setError(accountingErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async () => {
    setSaving(true);
    setError('');
    try {
      const { data } = await accountingApi.patch(`/parties/${party.id}`, { active: !party.active });
      refresh();
      onDone(data);
    } catch (requestError) {
      setError(accountingErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ac-form-inline">
      {!party && types.length > 1 && (
        <Field label="النوع"><Segmented value={type} onChange={setType} options={types.map((value) => ({ value, label: PARTY_TYPE_LABEL[value] }))} /></Field>
      )}
      <NoteField label="الاسم" value={name} onChange={setName} />
      <NoteField label="الهاتف (اختياري)" value={phone} onChange={setPhone} />
      {employee && (
        <>
          {!party && <Field label="عملة الراتب"><Segmented value={salaryCurrency} onChange={setSalaryCurrency} options={CURRENCY_OPTIONS} /></Field>}
          <NoteField label="الراتب الشهري" value={salary} onChange={(value) => setSalary(value.replace(/[^\d.]/g, ''))} />
        </>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      <button type="button" className="ac-btn ac-btn-primary ac-btn-block" disabled={saving || name.trim().length < 2 || (employee && !Number(salary))} onClick={submit}>حفظ</button>
      {party && (
        <button type="button" className="ac-btn ac-btn-danger-ghost ac-btn-block" disabled={saving} onClick={toggleActive}>
          {party.active ? 'إيقاف هذا الطرف (يبقى سجله محفوظاً)' : 'إعادة تفعيل الطرف'}
        </button>
      )}
    </div>
  );
}

function partySummary(party) {
  if (party.type === 'employee' && party.salary) {
    return (
      <>
        <span>راتب {formatMoney(party.salary.monthlySalary, party.currency)}</span>
        <span>متبقي {formatMoney(party.salary.remaining, party.currency)}</span>
      </>
    );
  }
  if (party.type === 'owner') {
    return (
      <>
        <span>هذا الشهر: {hasMoney(party.withdrawnThisMonth) ? <MoneyPair money={party.withdrawnThisMonth} /> : '—'}</span>
        <span>الإجمالي: {hasMoney(party.balance) ? <MoneyPair money={party.balance} /> : '—'}</span>
      </>
    );
  }
  const label = party.type === 'customer' ? 'لنا' : party.type === 'landlord' ? 'مستحق لنا' : 'علينا';
  return hasMoney(party.balance) ? <span>{label}: <MoneyPair money={party.balance} /></span> : <span>لا يوجد رصيد</span>;
}

export default function Parties() {
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const tab = PARTY_TABS.find((item) => item.id === search.get('tab')) || PARTY_TABS[0];
  const { data, loading, error } = useAccountingData('/parties');
  const [adding, setAdding] = useState(false);
  const list = (data || []).filter((party) => tab.types.includes(party.type));
  const wholesale = list.filter((party) => party.type === 'wholesale' && hasMoney(party.balance));
  const wholesaleTotal = wholesale.reduce((sum, party) => ({ USD: sum.USD + Math.max(party.balance.USD, 0), LBP: sum.LBP + Math.max(party.balance.LBP, 0) }), { USD: 0, LBP: 0 });

  return (
    <div className="ac-page">
      <PageTitle
        title="الأطراف"
        subtitle="الموردون والزبائن والموظفون والمالكون"
        action={tab.add.length > 0 && <button type="button" className="ac-btn ac-btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> إضافة</button>}
      />
      <div className="ac-filters">
        {PARTY_TABS.map((item) => <Chip key={item.id} active={item.id === tab.id} onClick={() => setSearch({ tab: item.id })}>{item.label}</Chip>)}
      </div>
      {tab.id === 'suppliers' && wholesale.length > 0 && (
        <section className="ac-settle">
          <div><strong>تسوية الأسبوع لأسواق الجملة</strong><small>المستحق على {wholesale.length} سوق</small></div>
          <MoneyPair money={wholesaleTotal} />
        </section>
      )}
      <DataState loading={loading && !data} error={error} empty={data && !list.length} emptyText="لا يوجد أحد في هذه القائمة بعد">
        <div className="ac-card">
          {list.map((party) => (
            <div className="ac-party-row" key={party.id}>
              <button type="button" className="ac-party-main" onClick={() => navigate(`/admin/accounts/parties/${party.id}`)}>
                <strong>{party.name}</strong>
                <small>{PARTY_TYPE_LABEL[party.type]}</small>
                <span className="ac-party-summary">{partySummary(party)}</span>
              </button>
              <div className="ac-party-actions">
                {PARTY_ACTIONS[party.type].map((action, index) => (
                  <button
                    type="button"
                    key={action.type}
                    className={`ac-btn ${index === 0 ? 'ac-btn-primary' : ''}`}
                    onClick={() => navigate(`/admin/accounts/new/${action.type}?party=${party.id}`)}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DataState>
      <Sheet open={adding} onClose={() => setAdding(false)} title="إضافة جديد">
        <PartyForm types={tab.add} onDone={() => setAdding(false)} />
      </Sheet>
    </div>
  );
}
