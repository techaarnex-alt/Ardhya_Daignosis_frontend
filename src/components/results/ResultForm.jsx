import { usePartialReport } from './PartialReport';
import CalculationInputs from './subcomponents/CalculationInputs';
import { api } from '../../api';
import DynamicResultInput from './subcomponents/DynamicResultInput';
import FormulaTooltip from './subcomponents/FormulaTooltip';
import WidalResultMatrix from './WidalResultMatrix';
import { useCalculationPreview } from './useCalculationPreview';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  LuGripVertical,
  LuSave,
  LuCheck,
  LuCircleAlert,
} from 'react-icons/lu';
import { patientName, date, sortTestsByCatalogueOrder } from '../../utils/helpers';
import { getReferenceRangeSelection, getResultFlag, normalizeBinaryResult } from '../../utils/referenceRange';
import { reportItemPayload } from '../../utils/reportRows';
import { encodeWidalValue, findWidalPanels, getWidalPanelState, isWidalPanelComplete } from '../../utils/widal';
import { useApp } from '../../context/AppContext';

// Only these qualitative investigations are recorded from a fixed list.
const DROPDOWN_RESULT_TESTS = new Set([
  'abo group',
  'rh(d) type',
  'chikungunya igm',
  'chikungunya igg',
  'dengue igg',
  'dengue igm',
  'scrub typhus igm',
  'scrub typhus igg',
  'anti-hav (total hepatitis a antibody)',
  'anti-hav igm',
  'anti-hav igg',
  'aso (anti-streptolysin o) qualitative',
  'dengue ns1',
]);

const isDropdownResultTest = (name) => DROPDOWN_RESULT_TESTS.has(String(name || '').trim().toLowerCase());

export default function ResultForm({ report: originalReport, patient, onFinalise }) {
  const { setNotice, testGroups, reorderReportTests, currentUser } = useApp();

  const partial = usePartialReport();
  const [finalising, setFinalising] = useState(false);
  const [appliedRows, setAppliedRows] = useState({});
  const report = useMemo(() => ({
    ...originalReport,
    tests: originalReport.tests.map((row) => ({
      ...row, ...appliedRows[row.reportItemId],
      parentPanelName: originalReport.bookedServices?.find((service) => service.serviceId === row.bookedServiceId)?.name || row.parentPanelName,
    })),
  }), [originalReport, appliedRows]);

  // 1. Initial order:
  // If report has explicit custom order, preserve its saved displayOrder.
  // Otherwise, default strictly to Test Catalogue order.
  const [orderedRows, setOrderedRows] = useState(() => {
    const rawTests = report.tests || [];
    if (report.hasCustomItemOrder) {
      return [...rawTests].sort(
        (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
      );
    }
    return sortTestsByCatalogueOrder(rawTests, testGroups);
  });

  // Keep orderedRows in sync if external report changes and user hasn't edited order locally
  useEffect(() => {
    const rawTests = report.tests || [];
    if (report.hasCustomItemOrder) {
      setOrderedRows(
        [...rawTests].sort(
          (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
        )
      );
    } else {
      setOrderedRows(sortTestsByCatalogueOrder(rawTests, testGroups));
    }
  }, [report.tests, report.hasCustomItemOrder, testGroups]);

  // 2. Controlled values keyed by reportItemId (or test.name)
  // so values remain permanently attached to their investigation row when dragged!
  const [valuesMap, setValuesMap] = useState(() => {
    const initial = {};
    (report.tests || []).forEach((t) => {
      const key = t.reportItemId || t.name;
      initial[key] = {
        value: t.value ?? '',
        optionIds: ['select', 'radio', 'multi-select'].includes(t.resultConfig?.control)
          ? (t.selectedOptions || []).map((item) => item.id)
          : undefined,
        remark: t.remark || '',
      };
    });
    return initial;
  });

  const widalPanels = useMemo(() => findWidalPanels(orderedRows), [orderedRows]);
  const [widalValues, setWidalValues] = useState(() => Object.fromEntries(
    findWidalPanels(report.tests).map((panel) => [panel.key, getWidalPanelState(panel)])
  ));
  const widalPanelByRowKey = useMemo(() => {
    const byRowKey = new Map();
    for (const panel of widalPanels) {
      for (const entry of panel.rowsByLabel.values()) {
        byRowKey.set(entry.row.reportItemId || entry.row.name, { panel, label: entry.definition.label });
      }
    }
    return byRowKey;
  }, [widalPanels]);

  const [draftVersion, setDraftVersion] = useState(report.version);
  const [draftMessage, setDraftMessage] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const canLoadApprovedFormulas = ['administrator', 'pathologist', 'technician'].includes(currentUser?.role);
  const canFinalize = ['administrator', 'pathologist'].includes(currentUser?.role);
  const [previewValues, setPreviewValues] = useState(valuesMap);
  const preview = useCalculationPreview(report, previewValues, appliedRows);
  const [formulaPreviews, setFormulaPreviews] = useState({});
  const [formulaPreviewError, setFormulaPreviewError] = useState('');
  useEffect(() => {
    const id = originalReport.backendId || originalReport.id;
    if (!id) return;
    const controller = new AbortController();
    // StrictMode cleans up its first effect before the scheduled request begins.
    const timer = setTimeout(() => {
      api.reportFormulaPreviews(id, controller.signal).then((records) => {
        if (!controller.signal.aborted) {
          setFormulaPreviews(records);
          setFormulaPreviewError('');
        }
      }).catch((error) => {
        if (!controller.signal.aborted) setFormulaPreviewError(error.message);
      });
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [originalReport.backendId, originalReport.id]);

  const updateFieldValue = (key, field, val, commitPreview = false) => {
    setValuesMap((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [field]: val,
      },
    }));
    if (commitPreview) {
      setPreviewValues((prev) => ({
        ...prev,
        [key]: { ...prev[key], [field]: val },
      }));
    }
  };

  // Reorder & drag state
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [isDirtyOrder, setIsDirtyOrder] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderSuccess, setOrderSuccess] = useState(false);

  const handleDragStart = (e, index) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', String(index));
    } catch {}
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDrop = (e, targetIndex) => {
    e.preventDefault();
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const next = [...orderedRows];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(targetIndex, 0, moved);
    setOrderedRows(next);
    setIsDirtyOrder(true);
    setOrderError('');
    setOrderSuccess(false);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleSaveOrder = async () => {
    setSavingOrder(true);
    setOrderError('');
    setOrderSuccess(false);
    try {
      const orderedItemIds = orderedRows
        .map((t) => t.reportItemId)
        .filter(Boolean);

      if (orderedItemIds.length !== orderedRows.length) {
        throw new Error('Some investigations are missing report item IDs. Please save or refresh.');
      }

      const ordered = await reorderReportTests(
        report.backendId || report.id || report.number,
        orderedItemIds
      );
      setDraftVersion(ordered?.version);
      setSavingOrder(false);
      setIsDirtyOrder(false);
      setOrderSuccess(true);
      setTimeout(() => setOrderSuccess(false), 3500);
    } catch (err) {
      setSavingOrder(false);
      setOrderError(err.message || 'Failed to save investigation order. Please retry.');
    }
  };

  const observations = () => orderedRows.map((test) => {
      const key = test.reportItemId || test.name;
      const widalEntry = widalPanelByRowKey.get(key);
      if (widalEntry) {
        const state = widalValues[widalEntry.panel.key] || getWidalPanelState(widalEntry.panel);
        return {
          ...test,
          value: state.interpretation || Object.values(state.rows).some((row) => Object.values(row).some(Boolean))
            ? encodeWidalValue(state.rows[widalEntry.label], state.interpretation) : '',
          optionIds: undefined,
          remark: test.remark || '',
        };
      }
      const vals = valuesMap[key] || {};
      const selection = getReferenceRangeSelection(test.range, patient?.gender);
      return {
        ...test,
        // Preserve the configured source only when it cannot safely be chosen.
        // The review marker lets the report show that condition without changing
        // already-finalized historical rows.
        range: selection.range || test.range,
        rangeSelectionStatus: selection.reviewRequired ? 'review-required' : '',
        value: vals.value !== undefined ? vals.value : test.value ?? '',
        optionIds: vals.optionIds,
        override: vals.override?.value && vals.override?.reason ? vals.override : undefined,
        remark: vals.remark !== undefined ? vals.remark : test.remark || '',
      };
    });
  const handleSubmit = async (event) => {
    event.preventDefault();
    const incompleteWidal = widalPanels.some((panel) => {
      const state = widalValues[panel.key] || getWidalPanelState(panel);
      const started = state.interpretation || Object.values(state.rows).some((row) => Object.values(row).some(Boolean));
      return (!partial.enabled || started) && !isWidalPanelComplete(state);
    });
    if (incompleteWidal) {
      setDraftMessage('Complete every Widal dilution and select RESULT before finalising.');
      return;
    }
    if (finalising) return;
    const reportedOn = new FormData(event.currentTarget).get('reportedOn');
    const tests = observations();
    setFinalising(true);
    try {
      const submission = await partial.prepareSubmission(report, tests.map(reportItemPayload));
      if (submission) {
        await onFinalise({ ...report, tests }, { ...submission, expectedVersion: draftVersion, reportedOn });
      }
    } catch (error) {
      setDraftMessage(error.message);
    } finally {
      setFinalising(false);
    }
  };
  const attemptedFormulaLoad = useRef(false);
  const applyApprovedFormulas = useCallback(async () => {
    setSavingDraft(true);
    setDraftMessage('');
    try {
      const result = await api.applyApprovedFormulas(report.backendId || report.id, draftVersion);
      setDraftVersion(result.version);
      if (result.applied) {
        setAppliedRows(Object.fromEntries(result.items.map((row) => [row._id, {
          formulaSnapshot: row.formulaSnapshot, resultConfig: row.resultConfig, optional: row.optional, unit: row.unitSnapshot,
        }])));
      }
      setDraftMessage(result.applied ? 'Approved formulas loaded.' : '');
    } catch (error) { setDraftMessage(error.message); }
    finally { setSavingDraft(false); }
  }, [report.backendId, report.id, draftVersion]);

  useEffect(() => {
    if (!canLoadApprovedFormulas || !draftVersion || attemptedFormulaLoad.current ||
        !originalReport.tests.some((row) => row.formulaSnapshot || (!row.resultConfig && !String(row.value ?? '').trim()))) return;
    attemptedFormulaLoad.current = true;
    applyApprovedFormulas();
  }, [applyApprovedFormulas, canLoadApprovedFormulas, draftVersion, originalReport.tests]);

  const saveDraft = async () => {
    setSavingDraft(true);
    setDraftMessage('');
    try {
      const updated = await api.saveResults(
        report.backendId || report.id,
        observations().map(reportItemPayload),
        draftVersion
      );
      setDraftVersion(updated.version);
      setDraftMessage('Draft results saved.');
    } catch (error) { setDraftMessage(error.message); }
    finally { setSavingDraft(false); }
  };

  return (
    <form className="panel result-form" onInvalid={(event) => {
      if (event.target === event.currentTarget.querySelector(':invalid') && event.target.validity.valueMissing) setNotice({ type: 'error', message: 'Complete required results or enable partial reporting.' });
    }} onSubmit={handleSubmit}>
      <header>
        <div>
          <h2>
            {report.number} · {patientName(patient)}
          </h2>
          <p>{[...new Set(report.bookedServices?.length ? report.bookedServices.map((service) => service.name).filter(Boolean) : orderedRows.map((test) => test.parentPanelName || test.name))].join(', ')}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {report.hasCustomItemOrder && (
            <span
              style={{
                fontSize: '11px',
                fontWeight: 650,
                color: '#15803d',
                background: '#dcfce7',
                padding: '3px 8px',
                borderRadius: '4px',
              }}
            >
              Custom Order Saved
            </span>
          )}
          <span className="status draft">Draft</span>
        </div>
      </header>

      {/* Reorder Toolbar */}
      <div className="result-order-toolbar">
        <p className="reorder-instructions">
          <LuGripVertical /> Drag rows to change the test order in results and the report.
        </p>
        <div className="order-actions-group">
          {orderSuccess && (
            <span style={{ fontSize: '12px', color: '#15803d', fontWeight: 600 }}>
              <LuCheck style={{ verticalAlign: 'middle', marginRight: '4px' }} /> Order saved!
            </span>
          )}
          <button
            type="button"
            className={`save-order-btn ${isDirtyOrder ? 'is-dirty' : ''}`}
            onClick={handleSaveOrder}
            disabled={savingOrder || (!isDirtyOrder && !orderError)}
            title={isDirtyOrder ? 'Save changes to database' : 'Order is currently saved'}
          >
            <LuSave /> {savingOrder ? 'Saving Order...' : isDirtyOrder ? 'Save New Order' : 'Order Saved'}
          </button>
        </div>
      </div>

      {orderError && (
        <div className="reorder-error-banner" role="alert">
          <span>
            <LuCircleAlert style={{ verticalAlign: 'middle', marginRight: '6px' }} />
            {orderError}
          </span>
          <button
            type="button"
            className="reorder-retry-btn"
            onClick={handleSaveOrder}
          >
            Retry
          </button>
        </div>
      )}

      {orderSuccess && (
        <div className="reorder-success-banner" role="status">
          <LuCheck /> Investigation order updated successfully. This sequence will appear in Result Entry and the generated report / PDF.
        </div>
      )}

      <CalculationInputs reportId={report.backendId || report.id} rows={report.tests} version={draftVersion} busy={savingDraft} preview={preview} canResolve={canFinalize}
        onSaved={(updated) => {
          setDraftVersion(updated.version);
          setAppliedRows((previous) => {
            const next = { ...previous };
            for (const row of updated.items) next[row._id] = { ...next[row._id],
              specimenContext: row.specimenContext, calculation: row.calculation };
            return next;
          });
        }} />
      {(preview.error || formulaPreviewError) && <p role="alert">{preview.error || formulaPreviewError}</p>}
      <div className="table-scroll">
        <table className="app-table result-table clinical-result-table">
          <thead>
            <tr>
              <th className="th-drag">Order</th>
              <th>Test</th>
              <th>Formula / Flag</th>
              <th>Value</th>
              <th>Unit</th>
              <th>Reference range</th>
              <th>Remark</th>
            </tr>
          </thead>
          <tbody>
            {orderedRows.map((test, index) => {
              const rowKey = test.reportItemId || test.name;
              const widalEntry = widalPanelByRowKey.get(rowKey);
              if (widalEntry) {
                const firstRow = widalEntry.panel.rowsByLabel.values().next().value.row;
                if ((firstRow.reportItemId || firstRow.name) !== rowKey) return null;
                const state = widalValues[widalEntry.panel.key] || getWidalPanelState(widalEntry.panel);
                return (
                  <tr key={widalEntry.panel.key} className="widal-result-row">
                    <td colSpan="7" className="widal-result-cell">
                      {[...widalEntry.panel.rowsByLabel.values()].map(({ row }) => {
                        const key = row.reportItemId || row.name;
                        return <input key={key} type="hidden" name={`${row.name}-remark`} value={valuesMap[key]?.remark ?? row.remark ?? ''} readOnly />;
                      })}
                      <WidalResultMatrix
                        state={state}
                        onDilutionChange={(label, dilution, value) => setWidalValues((previous) => ({
                          ...previous,
                          [widalEntry.panel.key]: {
                            ...state,
                            rows: {
                              ...state.rows,
                              [label]: { ...state.rows[label], [dilution]: value },
                            },
                          },
                        }))}
                        onInterpretationChange={(interpretation) => setWidalValues((previous) => ({
                          ...previous,
                          [widalEntry.panel.key]: { ...state, interpretation },
                        }))}
                      />
                    </td>
                  </tr>
                );
              }
              const currentVals = valuesMap[rowKey] || {
                value: test.value ?? '',
                remark: test.remark || '',
              };
              const isDragging = dragIndex === index;
              const isOver = dragOverIndex === index;
              const calculated = preview[rowKey];
              const reference = normalizeBinaryResult(test.range);
              const binaryLabels = ['reactive', 'non-reactive'].includes(reference) ? ['Non-reactive', 'Reactive'] : ['Negative', 'Positive'];
              const usesDropdown = isDropdownResultTest(test.name);
              const isNegativePositive = usesDropdown && ['negative', 'positive', 'reactive', 'non-reactive'].includes(reference) && !test.formulaSnapshot;
              const binaryOptions = (test.resultConfig?.options || []).filter((item) => item.isActive && binaryLabels.some((label) => normalizeBinaryResult(label) === normalizeBinaryResult(item.label)));
              const binaryUsesIds = binaryOptions.length === 2 && Array.isArray(currentVals.optionIds);
              const binaryValue = binaryUsesIds ? binaryOptions.find((item) => currentVals.optionIds.includes(item.id))?.label || '' : currentVals.value;
              const binaryAbnormal = isNegativePositive && binaryLabels.some((label) => normalizeBinaryResult(label) === normalizeBinaryResult(binaryValue)) && normalizeBinaryResult(binaryValue) !== reference;
              const rangeSelection = getReferenceRangeSelection(test.range, patient?.gender);
              const displayedRange = rangeSelection.displayRange;
              const flag = test.formulaSnapshot ? (calculated?.resultFlag || getResultFlag(calculated?.value, rangeSelection.range, test.alertable))
                : Array.isArray(currentVals.optionIds) ? (test.resultConfig?.options.some((item) =>
                  currentVals.optionIds.includes(item.id) && item.interpretation === 'abnormal') ? 'A' : '')
                  : getResultFlag(currentVals.value, rangeSelection.range, test.alertable);
              const options = test.legacyResultOptions || [];
              const bloodGroupOptions = ['A', 'B', 'O', 'AB'];
              const isBloodGroup = String(test.name || '').trim().toLowerCase() === 'abo group';

              return (
                <tr
                  key={rowKey}
                  draggable
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragEnd={handleDragEnd}
                  onDrop={(e) => handleDrop(e, index)}
                  className={`result-row ${isDragging ? 'is-dragging' : ''} ${
                    isOver ? 'is-drag-over' : ''
                  }`}
                >
                  <td className="td-drag">
                    <div className="drag-cell-content">
                      <span
                        className="row-drag-handle"
                        title="Drag to reorder investigation"
                      >
                        <LuGripVertical />
                      </span>
                      <span className="row-order-badge">#{index + 1}</span>
                    </div>
                  </td>
                  <td>
                    <b className={test.parentPanelName || test.testType === 'multi_parameter' ? 'pl-3' : ''}>{test.name}</b>
                    {test.parentPanelName && (
                      <span
                        style={{
                          display: 'block',
                          width: 'fit-content',
                          margin: '3px 0 0 12px',
                          fontSize: '10px',
                          padding: '1px 5px',
                          borderRadius: '3px',
                          background: '#e6f9f6',
                          color: '#08cbad',
                          fontWeight: 600,
                        }}
                      >
                        {test.parentPanelName}
                      </span>
                    )}
                    {!test.parentPanelName && test.category && (
                      <small className="result-test-category">
                        {test.category}
                      </small>
                    )}
                  </td>
                  <td>{!isNegativePositive && <FormulaTooltip snapshot={test.formulaSnapshot || formulaPreviews[rowKey]} calculation={calculated?.calculation} canEdit={['administrator', 'pathologist'].includes(currentUser?.role)} />}
                      {!isNegativePositive && flag && flag !== 'A' && (
                        <strong
                          className="result-range-flag"
                          title={flag === 'L' ? 'Low' : flag === 'H' ? 'High' : 'Abnormal'}
                        >
                          {flag}
                        </strong>
                      )}
                  </td>
                  <td>
                    <div className="result-observed-field"
                      onBlur={() => {
                        const committed = previewValues[rowKey];
                        if (committed?.value !== currentVals.value || committed?.optionIds !== currentVals.optionIds) {
                          setPreviewValues((prev) => ({ ...prev, [rowKey]: currentVals }));
                        }
                      }}>
                      {isNegativePositive && !test.resultConfig ? (
                        <select aria-label={test.name + ' result'} required={!partial.enabled && !test.optional}
                          value={binaryUsesIds ? currentVals.optionIds[0] || '' : (binaryLabels.find((option) => normalizeBinaryResult(option) === normalizeBinaryResult(currentVals.value)) || '')}
                          style={{ fontWeight: binaryAbnormal ? 700 : 400 }}
                          onChange={(event) => updateFieldValue(rowKey, binaryUsesIds ? 'optionIds' : 'value', binaryUsesIds ? (event.target.value ? [event.target.value] : []) : event.target.value, true)}>
                          <option value="">Select result</option>
                          {binaryUsesIds ? binaryOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>) :
                            binaryLabels.map((option) => <option key={option} value={option}>{option}</option>)}
                        </select>
                      ) : test.formulaSnapshot || test.resultConfig?.control === 'calculated' || test.resultConfig ? (
                        <DynamicResultInput allowPartial={partial.enabled} test={test} value={test.formulaSnapshot ? calculated?.value : currentVals.value}
                          optionIds={currentVals.optionIds} onValue={(value) => updateFieldValue(rowKey, 'value', value)}
                          onOptions={(ids) => updateFieldValue(rowKey, 'optionIds', ids, true)} />
                      ) : test.testType === 'document' || test.inputType === 'multiline' ? (
                        <textarea
                          name={test.name}
                          value={currentVals.value}
                          rows={3}
                          onChange={(e) =>
                            updateFieldValue(rowKey, 'value', e.target.value)
                          }
                          placeholder="Enter narrative findings..."
                          style={{ width: '100%', fontSize: '12px', padding: '6px' }}
                          required={!partial.enabled && !test.optional}
                        />
                      ) : usesDropdown && options.length ? (
                        <select
                          name={test.name}
                          aria-label={test.name + ' result'}
                          value={currentVals.value}
                          onChange={(e) => updateFieldValue(rowKey, 'value', e.target.value, true)}
                          required={!partial.enabled && !test.optional}
                        >
                          <option value="">Select result</option>
                          {currentVals.value && !options.includes(currentVals.value) && (
                            <option value={currentVals.value}>{currentVals.value}</option>
                          )}
                          {options.map((option) => <option key={option}>{option}</option>)}
                        </select>
                      ) : usesDropdown && isBloodGroup ? (
                        <select
                          name={test.name}
                          aria-label={test.name + ' result'}
                          value={currentVals.value}
                          onChange={(e) => updateFieldValue(rowKey, 'value', e.target.value, true)}
                          required={!partial.enabled && !test.optional}
                        >
                          <option value="">Select result</option>
                          {currentVals.value && !bloodGroupOptions.includes(currentVals.value) && (
                            <option value={currentVals.value}>{currentVals.value}</option>
                          )}
                          {bloodGroupOptions.map((option) => <option key={option} value={option}>{option}</option>)}
                        </select>
                      ) : (
                        <input
                          type="text"
                          name={test.name}
                          aria-label={test.name + ' result'}
                          value={currentVals.value}
                          onChange={(e) => updateFieldValue(rowKey, 'value', e.target.value)}
                          required={!partial.enabled && !test.optional}
                        />
                      )}
                    </div>
                    {test.formulaSnapshot?.definition && ['administrator', 'pathologist'].includes(currentUser?.role) &&
                      <details className="mt-1 text-xs">
                        <summary>Manual override</summary>
                        <input aria-label="Override value" value={currentVals.override?.value || ''}
                          onChange={(event) => updateFieldValue(rowKey, 'override', { ...currentVals.override, value: event.target.value })} />
                        <input aria-label="Override reason" placeholder="Reason (required)" minLength={5}
                          required={Boolean(currentVals.override?.value)} value={currentVals.override?.reason || ''}
                          onChange={(event) => updateFieldValue(rowKey, 'override', { ...currentVals.override, reason: event.target.value })} />
                      </details>}
                  </td>
                  <td>
                    <input
                      name={`${test.name}-unit`}
                      defaultValue={test.unit}
                      placeholder="Unit"
                      disabled
                      title="Unit is configured in test catalogue"
                    />
                  </td>
                  <td>
                    <input
                      name={`${test.name}-range`}
                      value={displayedRange}
                      placeholder="Reference range"
                      disabled
                      title={rangeSelection.reviewRequired ? 'The patient sex or matching configured range requires review' : 'Reference range is configured in test catalogue'}
                    />
                  </td>
                  <td>
                    <input
                      name={`${test.name}-remark`}
                      value={currentVals.remark}
                      onChange={(e) =>
                        updateFieldValue(rowKey, 'remark', e.target.value)
                      }
                      placeholder="Optional remark"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <footer
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: '16px',
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              fontWeight: 750,
              color: '#079e88',
            }}
          >
            Reported on:{' '}
            <input
              name="reportedOn"
              defaultValue={report.reportedOn || date()}
              style={{
                width: '110px',
                padding: '6px 8px',
                borderRadius: '6px',
                border: '1px solid #c7e8e2',
              }}
            />
          </label>
          <p style={{ margin: 0 }}>
            Verify observations, units, reference ranges and remarks before
            finalising.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {draftMessage && <p role="status">{draftMessage}</p>}
          <button type="button" disabled={savingDraft || finalising} onClick={saveDraft}>Save draft</button>
          {canFinalize && partial.controls(savingDraft || finalising)}
          {canFinalize && <button type="submit" disabled={savingDraft || finalising}>Finalise report</button>}
        </div>
      </footer>
    </form>
  );
}
