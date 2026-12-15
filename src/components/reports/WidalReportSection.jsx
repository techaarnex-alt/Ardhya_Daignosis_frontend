import React from 'react';
import { WIDAL_DILUTIONS, WIDAL_ROWS, getWidalPanelState } from '../../utils/widal';

export default function WidalReportSection({ panel }) {
  const state = getWidalPanelState(panel);
  return (
    <section className="widal-report-section">
      <div className="widal-report-department">Serology &amp; Immunology</div>
      <h2 className="widal-report-title">Widal Test</h2>
      <table className="widal-report-table">
        <colgroup>
          <col style={{ width: '34%' }} />
          {WIDAL_DILUTIONS.map((dilution) => <col key={dilution} style={{ width: '11%' }} />)}
        </colgroup>
        <thead>
          <tr>
            <th>Test Description</th>
            {WIDAL_DILUTIONS.map((dilution) => <th key={dilution}>1/{dilution}</th>)}
          </tr>
        </thead>
        <tbody>
          {WIDAL_ROWS.map(({ label }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {WIDAL_DILUTIONS.map((dilution) => (
                <td key={dilution}>
                  {state.rows[label][dilution] && <strong className="widal-report-symbol">{state.rows[label][dilution] === '-' ? '−' : '+'}</strong>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="widal-report-result">Result: <strong>{state.interpretation}</strong></p>
    </section>
  );
}
