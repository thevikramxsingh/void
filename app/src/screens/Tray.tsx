import type { ReactNode } from 'react';

/** Things that still need the user's yes (joining cards, and later chapters, sharing). Cards and threads no longer wait here: see Recent. */
export function Tray({ count, note, children }: { count: number; note?: string; children: ReactNode }) {
  if (!count && !note) return null;
  return (
    <section className="tray stack" aria-label="Void noticed">
      {count > 0 && <div className="row spread"><b>Void noticed {count === 1 ? '1 thing' : `${count} things`}</b>
        <span className="small muted">These wait for your yes.</span></div>}
      {note && <div className="small muted" role="status">{note}</div>}
      {children}
    </section>
  );
}
