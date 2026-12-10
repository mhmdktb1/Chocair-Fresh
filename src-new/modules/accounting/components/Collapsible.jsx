import { useState } from 'react';
import { ChevronDown, MoreHorizontal } from 'lucide-react';
import { Sheet } from './ui';

// Section whose content is hidden until the header is tapped.
export function Collapsible({ title, summary, defaultOpen = false, children, className = '' }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`ac-collapsible ${open ? 'is-open' : ''} ${className}`}>
      <button type="button" className="ac-collapsible-head" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span className="ac-collapsible-title">{title}</span>
        {summary && !open && <span className="ac-collapsible-summary">{summary}</span>}
        <ChevronDown size={18} className="ac-collapsible-chevron" />
      </button>
      {open && <div className="ac-collapsible-body">{children}</div>}
    </section>
  );
}

// "⋯" button that opens a short list of secondary actions.
export function MoreMenu({ title = 'المزيد', items, label = 'المزيد' }) {
  const [open, setOpen] = useState(false);
  const visible = items.filter(Boolean);
  if (!visible.length) return null;
  return (
    <>
      <button type="button" className="ac-icon-btn ac-more-btn" onClick={() => setOpen(true)} aria-label={label}><MoreHorizontal size={20} /></button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="ac-more">
          {visible.map((item) => (
            <button type="button" key={item.label} className="ac-more-item" onClick={() => { setOpen(false); item.onClick(); }}>{item.label}</button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
