import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, PageTitle, Sheet } from '../components/ui';
import { useRefresh } from '../hooks/useAccountingData';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';

const CONFIRMATION = 'حذف الحسابات';

export default function Reset() {
  const navigate = useNavigate();
  const { refresh } = useRefresh();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [nextRentMonth, setNextRentMonth] = useState('');

  const close = () => {
    if (busy) return;
    setOpen(false);
    setConfirmation('');
    setError('');
  };

  const reset = async () => {
    setBusy(true);
    setError('');
    try {
      const { data } = await accountingApi.post('/reset', { confirmation });
      setNextRentMonth(data.nextRentMonth);
      setOpen(false);
      setConfirmation('');
      refresh();
    } catch (requestError) {
      setError(`تعذرت إعادة الضبط وقد تكون غير مكتملة. راجع البيانات قبل المحاولة مجدداً: ${accountingErrorMessage(requestError)}`);
      refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ac-page">
      <PageTitle title="إعادة ضبط الحسابات" subtitle="حذف بيانات التجربة والبدء من جديد" />
      {nextRentMonth && <Alert>تمت إعادة الضبط. يستأنف احتساب الإيجار تلقائياً من <bdi dir="ltr">{nextRentMonth}</bdi>.</Alert>}
      <Alert tone="error">
        سيُحذف كل سجل العمليات والأرصدة والأشخاص المضافين نهائياً، بما في ذلك البيانات الحقيقية إن وُجدت. لا يمكن التراجع عن ذلك.
      </Alert>
      <div className="ac-card ac-reset-info">
        <p>سيُعاد إنشاء الأشخاص الافتراضيين، وتبقى إعدادات الإيجار والكهرباء كما هي. يبدأ احتساب الإيجار مجدداً الشهر المقبل.</p>
        <p>لن تتأثر طلبات المتجر أو حسابات المستخدمين. يُحتفظ بسجل التدقيق الإداري.</p>
      </div>
      <button type="button" className="ac-btn ac-btn-danger" onClick={() => { setNextRentMonth(''); setOpen(true); }}>إعادة ضبط الحسابات</button>
      <button type="button" className="ac-btn" onClick={() => navigate('/admin/accounts')}>العودة للرئيسية</button>
      <Sheet open={open} onClose={close} title="تأكيد الحذف النهائي">
        <div className="ac-reset-info">
          <Alert tone="error">ستُحذف جميع بيانات المحاسبة المذكورة أعلاه، وليس بيانات التجربة فقط.</Alert>
          <label className="ac-summary-search">
            اكتب «{CONFIRMATION}» للتأكيد
            <input className="ac-text" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" disabled={busy} />
          </label>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="ac-row-actions">
            <button type="button" className="ac-btn ac-btn-danger" disabled={busy || confirmation !== CONFIRMATION} onClick={reset}>{busy ? 'جارٍ الحذف...' : 'حذف الحسابات نهائياً'}</button>
            <button type="button" className="ac-btn" disabled={busy} onClick={close}>إلغاء</button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
