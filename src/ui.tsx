import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Sheet({ title, subtitle, onClose, children }: { title?: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const pad = document.querySelector('.pad');
    const prev = pad instanceof HTMLElement ? pad.style.overflow : '';
    if (pad instanceof HTMLElement) pad.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      if (pad instanceof HTMLElement) pad.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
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

/** The same dialog everywhere a native confirm() used to interrupt. */
export function ConfirmDialog({ title, body, confirmLabel = 'Confirm', danger = false, onConfirm, onCancel }: { title: string; body: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onCancel: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const node = (
    <>
      <button className="backdrop" aria-label="Close" onClick={onCancel} />
      <div className="modal" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <p className="note">{body}</p>
        <div className="actions">
          <button className="ghost" onClick={onCancel}>Cancel</button>
          <button className={danger ? 'danger' : 'primary'} data-testid={danger ? 'confirm-delete' : 'confirm-yes'} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </>
  );
  if (typeof document === 'undefined') return node;
  return createPortal(node, document.body);
}
