import React from 'react';
import { WIDAL_DILUTIONS, WIDAL_ROWS } from '../../utils/widal';

export default function WidalResultMatrix({ state, onDilutionChange, onInterpretationChange }) {
  return (
    <section className="widal-result-entry" aria-label="Widal Test dilution matrix">
      <h3>Widal Test</h3>
      <table className="widal-result-matrix">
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
                  <select
                    aria-label={`${label}, 1/${dilution}`}
                    value={state.rows[label][dilution]}
                    onChange={(event) => onDilutionChange(label, dilution, event.target.value)}
                  >
                    <option value="">Select</option>
                    <option value="+">+ (Reactive)</option>
                    <option value="-">− (Non-Reactive)</option>
                  </select>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <label className="widal-final-result">
        <span>Result</span>
        <select aria-label="Widal final result" value={state.interpretation} onChange={(event) => onInterpretationChange(event.target.value)}>
          <option value="">Select</option>
          <option value="Positive">Positive</option>
          <option value="Negative">Negative</option>
          <option value="Inconclusive">Inconclusive</option>
        </select>
      </label>
    </section>
  );
}
