import { useState } from 'react';
import { Check, Undo2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';
import { useRefresh } from '../hooks/useAccountingData';
import { Alert, ImpactList, Isolated, Sheet } from './ui';
import { Collapsible } from './Collapsible';

// Shown after saving: states exactly what changed and offers an immediate undo.
export default function ResultSheet({ result, onClose }) {
  const navigate = useNavigate();
  const { refresh } = useRefresh();
  const [undone, setUndone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!result) return null;
  const { operation, warnings = [], edited } = result;

  const undo = async () => {
    setBusy(true);
    setError('');
    try {
      await accountingApi.post(`/operations/${operation.id}/void`, { reason: 'تراجع فوري' });
      setUndone(true);
      refresh();
    } catch (requestError) {
      setError(accountingErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={undone ? 'تم التراجع' : edited ? 'تم تعديل العملية' : 'تم الحفظ'}
      footer={(
        <div className="ac-row-actions">
          <button type="button" className="ac-btn ac-btn-primary" onClick={() => navigate('/admin/accounts/new')}>عملية جديدة</button>
          <button type="button" className="ac-btn" onClick={() => navigate('/admin/accounts')}>الرئيسية</button>
          {!undone && !edited && (
            <button type="button" className="ac-btn ac-btn-danger-ghost" onClick={undo} disabled={busy}><Undo2 size={16} /> تراجع</button>
          )}
        </div>
      )}
    >
      <div className={`ac-result ${undone ? 'is-undone' : ''}`}>
        <span className="ac-result-icon"><Check size={26} /></span>
        <strong><Isolated text={operation.summary} /></strong>
        {!undone && <p>تم تحديث الأرصدة المرتبطة</p>}
      </div>
      {!undone && <Collapsible title="ماذا تغيّر؟"><ImpactList lines={operation.impact} /></Collapsible>}
      {undone && <p className="ac-hint">أُلغيت العملية وأُعيدت كل الأرصدة كما كانت. تبقى مسجلة في السجل كعملية ملغاة.</p>}
      {warnings.map((warning) => <Alert key={warning}>{warning}</Alert>)}
      {error && <Alert tone="error">{error}</Alert>}
    </Sheet>
  );
}
