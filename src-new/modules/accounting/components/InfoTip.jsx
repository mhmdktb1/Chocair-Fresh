import { useState } from 'react';
import { Info } from 'lucide-react';
import { Sheet } from './ui';

// A small ⓘ symbol: tap to read the explanation, so screens stay uncluttered.
export default function InfoTip({ title = 'معلومة', children, label = 'شرح' }) {
  const [open, setOpen] = useState(false);
  if (!children) return null;
  return (
    <>
      <button type="button" className="ac-info" onClick={() => setOpen(true)} aria-label={label}><Info size={17} /></button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="ac-info-text">{children}</div>
      </Sheet>
    </>
  );
}
