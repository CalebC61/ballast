import type { ReactNode } from 'react';

export function Sheet({ title, subtitle, onClose, children }: { title?: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  return (
    <>
      <button className="backdrop" aria-label="Close" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label={title ?? 'Menu'}>
        <div className="handle" />
        {title && <h2>{title}</h2>}
        {subtitle && <p className="small muted" style={{ marginTop: 0 }}>{subtitle}</p>}
        {children}
      </div>
    </>
  );
}
