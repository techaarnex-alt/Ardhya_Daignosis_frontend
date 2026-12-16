import React, { useRef, useState } from 'react';
import { api } from '../../api';
import './PartialReport.css';

export function usePartialReport() {
  const [enabled, setEnabled] = useState(false);
  const [missing, setMissing] = useState([]);
  const dialog = useRef(null);
  const resolve = useRef(null);

  // Keep the submitted flag and the exact reviewed observations together.
  async function prepareSubmission(report, items) {
    const payload = { items, allowPartial: enabled };
    return await approve(report, items) ? payload : null;
  }

  async function approve(report, items) {
    if (!enabled) return true;
    const target = dialog.current;
    setMissing([]);
    target.showModal();
    let rows;
    try {
      rows = await api.previewReportResults(report.backendId || report.id, items);
    } catch (error) {
      target.close();
      throw error;
    }
    if (!dialog.current || !target.open) return false;
    const blanks = rows.filter((row) => !String(row.value ?? '').trim());
    if (!blanks.length || blanks.length === rows.length) target.close();
    if (blanks.length === rows.length) throw new Error('Enter at least one result before finalising.');
    if (!blanks.length) return true;
    setMissing(blanks.map((row) => {
      const parent = report.bookedServices?.find((s) => s.serviceId === row.bookedServiceId)?.name || row.parentPanelName;
      return { id: row._id, name: [parent, row.testNameSnapshot].filter(Boolean).join(' / ') };
    }));
    return new Promise((done) => {
      resolve.current = done;
    });
  }

  function finish(confirmed) {
    dialog.current.close();
    resolve.current?.(confirmed);
    resolve.current = null;
    if (!confirmed) requestAnimationFrame(() => dialog.current?.closest('form')?.querySelector('button[type=submit]')?.focus());
  }

  const controls = (busy) => <>
    <button type="button" className="partial-switch" role="switch" aria-checked={enabled}
      aria-disabled={busy} onClick={() => !busy && setEnabled(!enabled)}>Allow partial report</button>
    <dialog ref={dialog} className="partial-warning" aria-label="Finalise partial report?"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => { event.preventDefault(); finish(false); }}>
      {!missing.length ? <p role="status">Checking results...</p> : <>
      <h3>Finalise partial report?</h3>
      <p>{missing.length} missing or dependent results will be excluded.</p>
      <ul tabIndex={0}>{missing.map(({ id, name }) => <li key={id}>{name}</li>)}</ul>
      <div>
        <button type="button" className="secondary" onClick={() => finish(false)}>Cancel</button>
        <button type="button" onClick={() => finish(true)}>Finalise partial report</button>
      </div>
      </>}
    </dialog>
  </>;
  return { enabled, setEnabled, prepareSubmission, controls };
}
