import { createElement } from 'react';
import { ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { OPERATIONS } from '../utils/operationTypes';
import ResultSheet from './ResultSheet';
import { Alert, ImpactList } from './ui';

export function PreviewPanel({ preview }) {
  if (preview.ok && preview.operation) {
    return (
      <section className="ac-preview">
        <h3>ما الذي سيتغيّر عند الحفظ</h3>
        <ImpactList lines={preview.operation.impact} />
      </section>
    );
  }
  if (preview.ok === false && preview.error) return <Alert tone="error">{preview.error}</Alert>;
  return null;
}

export default function FormShell({ type, editId, children, preview, error, saving, canSave, onSave, result }) {
  const navigate = useNavigate();
  const meta = OPERATIONS[type];
  return (
    <div className="ac-form">
      <header className={`ac-form-header tone-${meta.tone}`}>
        <button type="button" className="ac-icon-btn" onClick={() => navigate(-1)} aria-label="رجوع"><ArrowRight size={22} /></button>
        <span className="ac-form-icon">{createElement(meta.icon, { size: 22 })}</span>
        <div><h1>{editId ? `تعديل: ${meta.label}` : meta.label}</h1><p>{meta.hint}</p></div>
      </header>
      <div className="ac-form-body">
        {children}
        <PreviewPanel preview={preview} />
        {error && <Alert tone="error">{error}</Alert>}
      </div>
      <div className="ac-savebar">
        <button type="button" className="ac-btn ac-btn-primary ac-btn-block" disabled={!canSave || saving} onClick={onSave}>
          {saving ? 'جارٍ الحفظ...' : editId ? 'حفظ التعديل' : 'حفظ'}
        </button>
      </div>
      <ResultSheet result={result} onClose={() => navigate('/admin/accounts')} />
    </div>
  );
}
