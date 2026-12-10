import { createElement, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import GenericForm from '../components/GenericForm';
import { Collapsible } from '../components/Collapsible';
import { ClosingForm, StocktakeForm } from '../components/SpecialForms';
import { Alert, DataState, PageTitle } from '../components/ui';
import { useAccountingData } from '../hooks/useAccountingData';
import { formFromOperation } from '../utils/formState';
import { MORE_OPERATIONS, NEW_GROUPS, OPERATIONS, SHORT_LABEL } from '../utils/operationTypes';

export function NewOperationMenu() {
  const navigate = useNavigate();
  const go = (type) => navigate(`/admin/accounts/new/${type}`);
  const tile = (type) => {
    const meta = OPERATIONS[type];
    return (
      <button type="button" key={type} className={`ac-tile tone-${meta.tone}`} onClick={() => go(type)}>
        <span className="ac-tile-icon">{createElement(meta.icon, { size: 24 })}</span>
        <strong>{SHORT_LABEL[type]}</strong>
      </button>
    );
  };
  return (
    <div className="ac-page">
      <PageTitle title="ماذا تريد أن تسجّل؟" />
      {NEW_GROUPS.map((group) => (
        <section key={group.title} className="ac-section">
          <h2>{group.title}</h2>
          <div className="ac-tiles-icons">{group.types.map(tile)}</div>
        </section>
      ))}
      <Collapsible title="المزيد ⋯" summary="إقفال، عهدة، رصيد افتتاحي، جرد">
        <div className="ac-tiles-icons">{MORE_OPERATIONS.map(tile)}</div>
      </Collapsible>
    </div>
  );
}

export function OperationScreen() {
  const { type } = useParams();
  const [search] = useSearchParams();
  const editId = search.get('edit');
  const parties = useAccountingData('/parties');
  const editing = useAccountingData(editId ? `/operations/${editId}` : null);
  const [created, setCreated] = useState([]);

  if (!OPERATIONS[type]) return <Navigate to="/admin/accounts/new" replace />;
  if (parties.error || editing.error) return <div className="ac-page"><Alert tone="error">{parties.error || editing.error}</Alert></div>;
  if (!parties.data || (editId && !editing.data)) return <div className="ac-page"><DataState loading /></div>;
  if (editing.data && editing.data.type !== type) return <Navigate to="/admin/accounts/new" replace />;

  const list = [...parties.data, ...created.filter((party) => !parties.data.some((item) => item.id === party.id))];
  const initial = editing.data ? formFromOperation(editing.data) : undefined;
  const key = `${type}-${editId || 'new'}`;
  const onPartyCreated = (party) => setCreated((current) => [...current, party]);

  if (type === 'daily_closing') return <ClosingForm key={key} initial={initial} editId={editId} />;
  if (type === 'stocktake') return <StocktakeForm key={key} initial={initial} editId={editId} />;
  return <GenericForm key={key} type={type} initial={initial} editId={editId} parties={list} onPartyCreated={onPartyCreated} />;
}
