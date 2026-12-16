import React from 'react';

export default function DynamicResultInput({ test, allowPartial = false, value, optionIds = [], onValue, onOptions }) {
  const control = test.resultConfig?.control;
  const required = !allowPartial && (!test.optional || Boolean(test.resultConfig?.required));
  const options = test.resultConfig?.options?.filter((item) => item.isActive) || [];
  const label = test.name + ' result';
  if (control === 'calculated' || test.formulaSnapshot) {
    return <input aria-label={label} readOnly value={value ?? ''} className="!border-orange-400" />;
  }
  if (control === 'radio') return <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
    {options.map((item) => <label key={item.id}>
      <input type="radio" name={test.reportItemId} required={required} checked={optionIds.includes(item.id)}
        onChange={() => onOptions([item.id])} /> {item.label}
    </label>)}
    {optionIds.length > 0 && <button type="button" onClick={() => onOptions([])}>Clear</button>}
  </div>;
  if (control === 'select' || control === 'multi-select') {
    const multiple = control === 'multi-select';
    return <select aria-label={label} multiple={multiple} required={required}
      value={multiple ? optionIds : optionIds[0] || ''}
      onChange={(event) => onOptions([...event.target.selectedOptions].map((item) => item.value).filter(Boolean))}>
      {!multiple && <option value="">Select Result</option>}
      {options.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>;
  }
  if (control === 'textarea' || control === 'document') {
    return <textarea aria-label={label} required={required} rows={3} value={value} onChange={(event) => onValue(event.target.value)} />;
  }
  const numeric = ['numeric', 'decimal', 'integer'].includes(control);
  return <input aria-label={label} type={numeric ? 'number' : 'text'}
    step={control === 'integer' ? '1' : 'any'} required={required} value={value} onChange={(event) => onValue(event.target.value)} />;
}
