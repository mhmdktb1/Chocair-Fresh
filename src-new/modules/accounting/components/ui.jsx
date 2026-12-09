import { createElement, useEffect } from 'react';
import { AlertTriangle, ChevronLeft, X } from 'lucide-react';
import { dateLabel, formatMoney } from '../utils/format';
import { OPERATIONS } from '../utils/operationTypes';

export function MoneyPair({ money, showZero = false, className = '' }) {
  const lines = ['USD', 'LBP'].filter((currency) => showZero || Math.abs(money?.[currency] || 0) > 0);
  if (!lines.length) return <span className={`ac-money ${className}`}>$0.00</span>;
  return (
    <span className={`ac-money-pair ${className}`}>
      {lines.map((currency) => (
        <span key={currency} className={`ac-money ac-money-${currency.toLowerCase()}`}>{formatMoney(money[currency], currency)}</span>
      ))}
    </span>
  );
}

export function Segmented({ options, value, onChange, className = '' }) {
  return (
    <div className={`ac-segmented ${className}`} role="radiogroup">
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          role="radio"
          aria-checked={value === option.value}
          className={value === option.value ? 'is-active' : ''}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({ active, onClick, children, ...rest }) {
  return (
    <button type="button" className={`ac-chip ${active ? 'is-active' : ''}`} onClick={onClick} {...rest}>{children}</button>
  );
}

export function Sheet({ open, onClose, title, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);
  if (!open) return null;
  return (
    <div className="ac-sheet-layer" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="ac-sheet-backdrop" onClick={onClose} aria-label="إغلاق" />
      <div className="ac-sheet">
        <header>
          <h2>{title}</h2>
          <button type="button" className="ac-icon-btn" onClick={onClose} aria-label="إغلاق"><X size={20} /></button>
        </header>
        <div className="ac-sheet-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

export function Alert({ tone = 'warn', children }) {
  return (
    <div className={`ac-alert ac-alert-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <AlertTriangle size={18} /><div>{children}</div>
    </div>
  );
}

export function DataState({ loading, error, empty, emptyText = 'لا توجد بيانات', children }) {
  if (loading) return <div className="ac-state">جارٍ التحميل...</div>;
  if (error) return <Alert tone="error">{error}</Alert>;
  if (empty) return <div className="ac-state">{emptyText}</div>;
  return children;
}

// Keeps ISO dates (2026-12-09) readable left-to-right inside Arabic text.
export function Isolated({ text }) {
  return String(text ?? '').split(/(\d{4}-\d{2}-\d{2})/).map((part, index) => (index % 2 ? <bdi key={index} dir="ltr">{part}</bdi> : part));
}

export function PageTitle({ title, subtitle, action }) {
  return (
    <div className="ac-page-title">
      <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
      {action}
    </div>
  );
}

export function ImpactList({ lines }) {
  if (!lines?.length) return null;
  return (
    <ul className="ac-impact">
      {lines.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}
    </ul>
  );
}

const operationAmount = (op) => {
  if (op.type === 'daily_closing') {
    const sales = {};
    ['USD', 'LBP'].forEach((currency) => { sales[currency] = op.payload?.closing?.[currency]?.sales || 0; });
    return { money: sales, label: 'المبيعات' };
  }
  if (op.currency) return { money: { USD: op.currency === 'USD' ? op.amount : 0, LBP: op.currency === 'LBP' ? op.amount : 0 } };
  return { money: null };
};

export function OperationRow({ op, onClick, showDate = true }) {
  const meta = OPERATIONS[op.type];
  const { money, label } = operationAmount(op);
  return (
    <button type="button" className={`ac-op-row tone-${meta?.tone || 'slate'} ${op.status === 'voided' ? 'is-voided' : ''}`} onClick={onClick}>
      <span className="ac-op-icon">{meta ? createElement(meta.icon, { size: 20 }) : null}</span>
      <span className="ac-op-main">
        <strong><Isolated text={op.summary} /></strong>
        <small>{[showDate ? dateLabel(op.date) : '', op.note, op.status === 'voided' ? 'ملغاة' : ''].filter(Boolean).join(' • ')}</small>
      </span>
      <span className="ac-op-amount">
        {money && <MoneyPair money={money} />}
        {label && <small>{label}</small>}
      </span>
      <ChevronLeft size={16} className="ac-op-chevron" />
    </button>
  );
}
