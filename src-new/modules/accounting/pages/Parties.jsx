import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Field, NoteField } from '../components/fields';
import { MoreMenu } from '../components/Collapsible';
import { Alert, Chip, DataState, MoneyPair, PageTitle, Segmented, Sheet } from '../components/ui';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';
import { useAccountingData, useRefresh } from '../hooks/useAccountingData';
import { CURRENCY_OPTIONS, hasMoney } from '../utils/format';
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
    return <span>متبقي <MoneyPair money={{ USD: party.currency === 'USD' ? party.salary.remaining : 0, LBP: party.currency === 'LBP' ? party.salary.remaining : 0 }} /></span>;
  }
  if (party.type === 'owner') {
    return hasMoney(party.withdrawnThisMonth) ? <span>هذا الشهر <MoneyPair money={party.withdrawnThisMonth} /></span> : <span>لا سحب هذا الشهر</span>;
  }
  return hasMoney(party.balance) ? <MoneyPair money={party.balance} /> : <span>لا رصيد</span>;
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
  const go = (path) => () => navigate(path);

  return (
    <div className="ac-page">
      <PageTitle
        title="الأطراف"
        action={tab.add.length > 0 && <button type="button" className="ac-btn ac-btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> إضافة</button>}
      />
      <div className="ac-filters">
        {PARTY_TABS.map((item) => <Chip key={item.id} active={item.id === tab.id} onClick={() => setSearch({ tab: item.id })}>{item.label}</Chip>)}
      </div>
      {tab.id === 'suppliers' && wholesale.length > 0 && (
        <section className="ac-tab-total">
          <span>مستحق لأسواق الجملة ({wholesale.length})</span>
          <MoneyPair money={wholesaleTotal} />
        </section>
      )}
      <DataState loading={loading && !data} error={error} empty={data && !list.length} emptyText="لا يوجد أحد في هذه القائمة بعد">
        <div className="ac-card">
          {list.map((party) => {
            const [main, ...others] = PARTY_ACTIONS[party.type];
            return (
              <div className="ac-party-line" key={party.id}>
                <button type="button" className="ac-party-main" onClick={go(`/admin/accounts/parties/${party.id}`)}>
                  <strong>{party.name}</strong>
                  <span className="ac-party-summary">{partySummary(party)}</span>
                </button>
                {main && <button type="button" className="ac-btn ac-btn-primary" onClick={go(`/admin/accounts/new/${main.type}?party=${party.id}`)}>{main.label}</button>}
                <MoreMenu
                  title={party.name}
                  items={[
                    ...others.map((action) => ({ label: action.label, onClick: go(`/admin/accounts/new/${action.type}?party=${party.id}`) })),
                    { label: 'كشف الحساب', onClick: go(`/admin/accounts/parties/${party.id}`) },
                  ]}
                />
              </div>
            );
          })}
        </div>
      </DataState>
      <Sheet open={adding} onClose={() => setAdding(false)} title="إضافة جديد">
        <PartyForm types={tab.add} onDone={() => setAdding(false)} />
      </Sheet>
    </div>
  );
}
