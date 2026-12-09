import { createElement, useState } from 'react';
import { Pencil, Undo2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';
import { useAccountingData, useRefresh } from '../hooks/useAccountingData';
import { dateLabel } from '../utils/format';
import { OPERATIONS } from '../utils/operationTypes';
import { Alert, DataState, ImpactList, Isolated, Sheet } from './ui';

// Full details of one operation, with correction (edit) and cancellation (void).
export default function OperationDetail({ id, onClose }) {
  const navigate = useNavigate();
  const { refresh } = useRefresh();
  const { data: op, loading, error } = useAccountingData(id ? `/operations/${id}` : null);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const meta = op ? OPERATIONS[op.type] : null;

  const cancel = async () => {
    setBusy(true);
    setActionError('');
    try {
      await accountingApi.post(`/operations/${op.id}/void`, { reason });
      refresh();
      onClose();
    } catch (requestError) {
      setActionError(accountingErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={Boolean(id)}
      onClose={onClose}
      title={meta ? meta.label : 'تفاصيل العملية'}
      footer={op && op.status === 'active' && (
        confirming ? (
          <div className="ac-confirm">
            <input className="ac-text" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="سبب الإلغاء (اختياري)" />
            <div className="ac-row-actions">
              <button type="button" className="ac-btn ac-btn-danger" disabled={busy} onClick={cancel}>تأكيد الإلغاء</button>
              <button type="button" className="ac-btn" onClick={() => setConfirming(false)}>رجوع</button>
            </div>
          </div>
        ) : (
          <div className="ac-row-actions">
            <button type="button" className="ac-btn ac-btn-primary" onClick={() => navigate(`/admin/accounts/new/${op.type}?edit=${op.id}`)}><Pencil size={16} /> تعديل</button>
            <button type="button" className="ac-btn ac-btn-danger-ghost" onClick={() => setConfirming(true)}><Undo2 size={16} /> إلغاء العملية</button>
          </div>
        )
      )}
    >
      <DataState loading={loading} error={error}>
        {op && (
          <>
            <div className="ac-detail-head">
              {meta && <span className={`ac-op-icon tone-${meta.tone}`}>{createElement(meta.icon, { size: 22 })}</span>}
              <div><strong><Isolated text={op.summary} /></strong><small>{dateLabel(op.date)} • <bdi dir="ltr">{op.date}</bdi></small></div>
            </div>
            {op.status === 'voided' && <Alert>هذه العملية ملغاة{op.voidReason ? `: ${op.voidReason}` : ''}. لا تؤثر على أي رصيد.</Alert>}
            {op.note && <p className="ac-note">{op.note}</p>}
            <h3 className="ac-subtitle">الأثر على الحسابات</h3>
            <ImpactList lines={op.impact} />
            {op.revisionCount > 0 && <p className="ac-hint">عُدّلت هذه العملية {op.revisionCount} مرة، والنسخ السابقة محفوظة في السجل.</p>}
            {actionError && <Alert tone="error">{actionError}</Alert>}
          </>
        )}
      </DataState>
    </Sheet>
  );
}
