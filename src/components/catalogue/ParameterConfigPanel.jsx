import GlobalDependencySelector from './GlobalDependencySelector';
import { useApp } from '../../context/AppContext';
import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import ResultOptionsManager from './ResultOptionsManager';

const controls = {
  numeric: 'Numeric', integer: 'Integer', decimal: 'Decimal', text: 'Text', textarea: 'Long Text',
  select: 'Dropdown', radio: 'Radio', 'multi-select': 'Multi Select', calculated: 'Calculated', document: 'Document',
};

export default function ParameterConfigPanel({ testId, parameters = [], editable }) {
  const { currentUser } = useApp();
  const canApprove = ['administrator', 'pathologist'].includes(currentUser?.role);
  const rows = parameters.length ? parameters : [{ id: 'primary', name: 'Primary parameter' }];
  const [selected, setSelected] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('parameter');
    return rows.some((row) => String(row.id || row._id) === requested) ? requested : '';
  });
  const parameterId = selected || String(rows[0].id || rows[0]._id || '');
  const [stored, setStored] = useState(null);
  const [result, setResult] = useState(null);
  const [assignment, setAssignment] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [formulas, setFormulas] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    setResult(null);
    setSuggestion(null);
    if (editable) api.parameterConfig(testId, parameterId, 'formula-suggestions')
      .then((data) => { if (current) setSuggestion(data); })
      .catch(() => {});
    setMessage('');
    api.parameterConfig(testId, parameterId).then((data) => {
      if (!current) return;
      setStored(data);
      setResult(data?.draft?.result || data?.approved?.result || { control: 'numeric', required: true, options: [] });
      setAssignment((data?.draft ? data.draft.formula : data?.approved?.formula) || null);
    }).catch((error) => current && setMessage(error.message));
    return () => { current = false; };
  }, [testId, parameterId, editable]);
  useEffect(() => {
    if (editable) api.formulas().then(setFormulas).catch((error) => setMessage(error.message));
  }, [editable]);
  const formula = formulas.find((item) => item._id === assignment?.formulaId);
  const version = formula?.versions.find((item) => item.number === assignment.version);
  const save = async (approve = false) => {
    if (!approve && result.control === 'calculated' &&
        (!version || assignment.bindings.length !== version.definition.dependencies.length)) {
      setMessage('Select a formula and bind every required input before saving a calculated result.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      let record = stored;
      if (approve) {
        record = await api.parameterConfig(testId, parameterId, 'approve-config', 'POST', { expectedRevision: record?.__v ?? -1 });
      } else {
        record = await api.parameterConfig(testId, parameterId, 'configuration-draft', 'PATCH',
          { expectedRevision: record?.__v ?? -1, result, formula: assignment && {
            formulaId: assignment.formulaId, version: assignment.version,
            bindings: assignment.bindings.map(({ sourceName, sourceUnit, ...binding }) => binding),
          } });
      }
      setStored(record);
      setResult(record.draft.result || result);
      setMessage(approve ? 'Configuration approved.' : 'Draft saved.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };
  return (
    <section id="parameter-result-config" className="catalogue-result-config">
      <h2 className="section-title">Parameter result configuration</h2>
      <div className="config-fields">
        <label className="field-label">Parameter
          <select aria-label="Parameter" value={parameterId} disabled={busy} onChange={(event) => setSelected(event.target.value)}>
            {rows.map((row) => <option key={row.id || row._id} value={row.id || row._id}>{row.name}{row.unit ? ' (' + row.unit + ')' : ''}</option>)}
          </select>
        </label>
        {editable && result && <>
          <label className="field-label">Result type
            <select value={result.control} onChange={(event) => {
              setResult({ ...result, control: event.target.value });
              if (event.target.value !== 'calculated') setAssignment(null);
            }}>{Object.entries(controls).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
          <label className="config-required field-label">
            <input type="checkbox" checked={result.required} onChange={(event) => setResult({ ...result, required: event.target.checked })} />
            Required
          </label>
        </>}
      </div>
      {(!editable || result) && <div className="config-summary">
        {stored?.approved?.result ? 'Approved result type: ' + controls[stored.approved.result.control] : 'Legacy result configuration'}
        {stored?.approved?.result?.options?.filter((item) => item.isActive).map((item) => <div key={item.id}>{item.label}</div>)}
        {stored?.approved?.formula && <p>Approved formula version {stored.approved.formula.version}</p>}
      </div>}
      {editable && result && <>
        {['select', 'radio', 'multi-select'].includes(result.control) &&
          <ResultOptionsManager options={result.options} onChange={(options) => setResult({ ...result, options })} />}
        {suggestion && !assignment && <button type="button" disabled={Boolean(suggestion.blockedReason)} onClick={() => {
          setResult({ ...result, control: 'calculated' });
          setAssignment({ formulaId: suggestion.formulaId, version: suggestion.version, bindings: suggestion.bindings });
        }}>Use suggested formula</button>}
        {suggestion?.blockedReason && !assignment && <p role="status">{suggestion.blockedReason}</p>}
        {suggestion && !suggestion.blockedReason && !assignment && suggestion.missingInputs?.length > 0 &&
          <p>Review and complete inputs after selecting the formula: {suggestion.missingInputs.join(', ')}.</p>}
        {!assignment && result.control !== 'calculated' && new URLSearchParams(window.location.search).has('parameter') &&
          <p>Choose Calculated and bind the formula inputs before saving a formula assignment.</p>}
        {result.control === 'calculated' && <>
          <select aria-label="Approved formula" value={assignment?.formulaId || ''} onChange={(event) => {
            const item = formulas.find((entry) => entry._id === event.target.value);
            setAssignment(item ? { formulaId: item._id, version: item.activeVersion, bindings: [] } : null);
          }}>
            <option value="">Select approved formula</option>
            {formulas.filter((item) => item.activeVersion).map((item) =>
              <option key={item._id} value={item._id}>{item.versions.find((v) => v.number === item.activeVersion).definition.name}</option>)}
          </select>
          {version?.definition.dependencies.map((dep) => {
            const binding = assignment.bindings.find((item) => item.variable === dep.variable);
            if (dep.source === 'constant') return <label key={dep.variable}>{dep.variable} ({dep.requiredUnit || 'unitless'})
              <input type="number" step="any" value={binding?.constant ?? ''} onChange={(event) => {
                const value = event.target.value;
                setAssignment({ ...assignment, bindings: [...assignment.bindings.filter((item) => item.variable !== dep.variable),
                  ...(value === '' ? [] : [{ variable: dep.variable, constant: Number(value) }])] });
              }} />
            </label>;
            return <div key={dep.variable} className="grid gap-1"><label>{dep.variable} ({dep.requiredUnit || 'unitless'}) <select
              value={binding?.sourceType === 'cross-service' ? '' : binding?.parameterId || ''} onChange={(event) => setAssignment({
                ...assignment, bindings: [...assignment.bindings.filter((item) => item.variable !== dep.variable),
                  ...(event.target.value ? [{ variable: dep.variable, parameterId: event.target.value }] : [])],
              })}>
              <option value="">Select input</option>
              {rows.filter((row) => String(row.id || row._id) !== parameterId).map((row) =>
                <option key={row.id || row._id} value={row.id || row._id}>{row.name}</option>)}
            </select></label>
              <GlobalDependencySelector testId={testId} parameterId={parameterId} formulaId={assignment.formulaId}
                version={assignment.version} variable={dep.variable} binding={binding} onSelect={(next) =>
                  setAssignment({ ...assignment, bindings: [...assignment.bindings.filter((item) => item.variable !== dep.variable), next] })} />
            </div>;
          })}
        </>}
        <div className="config-actions">
          <button type="button" disabled={busy} onClick={() => save()}>Save configuration draft</button>
          {!canApprove && <p>An administrator or pathologist must approve the saved configuration.</p>}
          {canApprove && <button type="button" disabled={busy || !stored} onClick={() => save(true)}>Approve saved configuration</button>}
        </div>
      </>}
      {stored?.approvalHistory?.length > 0 && <details>
        <summary>Configuration history</summary>
        <ul>{stored.approvalHistory.map((entry) =>
          <li key={entry.revision}>Revision {entry.revision}: {controls[entry.configuration.result?.control] || 'Formula'} · {new Date(entry.approvedAt).toLocaleDateString()}</li>)}</ul>
      </details>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
