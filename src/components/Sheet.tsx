import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

export function Sheet({ onClose, children, title }: { onClose: () => void; children: ReactNode; title?: string }) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const root = document.getElementById('root');
    const wasInert = root?.inert ?? false;
    if (root) root.inert = true;
    document.body.style.overflow = 'hidden';
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close.current(); }
      if (e.key !== 'Tab') return;
      const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]') ?? []).filter((el) => el.getClientRects().length > 0);
      const first = items[0], last = items[items.length - 1];
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (root) root.inert = wasInert;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(<>
    <div className="sheet-backdrop" onClick={onClose} />
    <div ref={dialog} tabIndex={-1} className="sheet" role="dialog" aria-modal="true" aria-label={title ?? 'Options'}>
      <div className="spread sheet-heading">{title ? <h3>{title}</h3> : <span />}<button className="sheet-close" aria-label="Close" onClick={onClose}>×</button></div>
      {children}
    </div>
  </>, document.body);
}

export function Confirm({ title, body, confirmLabel = 'Confirm', danger, onConfirm, onCancel }: {
  title: string; body?: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  return <Sheet onClose={onCancel} title={title}>
    {body && <p className="muted small" style={{ margin: '8px 0 0' }}>{body}</p>}
    <div className="row mt16">
      <button className="btn btn--ghost grow" onClick={onCancel}>Cancel</button>
      <button className={`btn grow ${danger ? 'btn--danger' : ''}`} onClick={onConfirm}>{confirmLabel}</button>
    </div>
  </Sheet>;
}
