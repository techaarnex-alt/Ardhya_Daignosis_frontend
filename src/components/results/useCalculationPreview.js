import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';

export function useCalculationPreview(report, values, calculationContext) {
  const [preview, setPreview] = useState({});
  const id = report.backendId || report.id;
  const payload = useMemo(() => {
    if (!report.tests.some((row) => row.formulaSnapshot)) return null;
    const items = report.tests
      .filter((row) => row.reportItemId && !row.formulaSnapshot && row.resultConfig?.control !== 'calculated')
      .map((row) => {
        const input = values[row.reportItemId] || {};
        return {
          reportItemId: row.reportItemId,
          ...(Array.isArray(input.optionIds)
            ? { optionIds: input.optionIds }
            : { value: String(input.value ?? row.value ?? '').trim() }),
        };
      });
    items.sort((a, b) => a.reportItemId.localeCompare(b.reportItemId));
    return JSON.stringify(items);
  }, [report.tests, values]);

  useEffect(() => {
    if (!id || payload === null) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const rows = await api.previewReportResults(id, JSON.parse(payload), controller.signal);
        if (!controller.signal.aborted) setPreview(Object.fromEntries(rows.map((row) => [row._id, row])));
      } catch (error) {
        if (!controller.signal.aborted) setPreview({ error: error.message });
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [id, payload, calculationContext]);
  return payload === null ? {} : preview;
}
