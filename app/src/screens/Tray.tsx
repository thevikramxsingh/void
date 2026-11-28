import type { ReactNode } from 'react';

/** The one proposal tray ("Void noticed 2 things"). Cards use it now; threads, chapters, moments, wins and brief versions reuse it later. */
export function Tray({ count, note, children }: { count: number; note?: string; children: ReactNode }) {
  if (!count && !note) return null;
  return (
    <section className="tray stack" aria-label="Void noticed">
      {count > 0 && <div className="row spread"><b>Void noticed {count === 1 ? '1 thing' : `${count} things`}</b>
        <span className="small muted">Nothing is kept until you say so.</span></div>}
      {note && <div className="small muted" role="status">{note}</div>}
      {children}
    </section>
  );
}
