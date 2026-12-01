import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Sheet({ title, subtitle, onClose, children }: { title?: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const pad = document.querySelector('.pad');
    if (!(pad instanceof HTMLElement)) return;
    const prev = pad.style.overflow;
    pad.style.overflow = 'hidden';
    return () => { pad.style.overflow = prev; };
  }, []);
  const node = (
    <>
      <button className="backdrop" aria-label="Close" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label={title ?? 'Menu'} data-testid="sheet">
        <div className="handle" />
        {title && <h2>{title}</h2>}
        {subtitle && <p className="small muted" style={{ marginTop: 0 }}>{subtitle}</p>}
        {children}
      </div>
    </>
  );
  if (typeof document === 'undefined') return node;
  return createPortal(node, document.body);
}
