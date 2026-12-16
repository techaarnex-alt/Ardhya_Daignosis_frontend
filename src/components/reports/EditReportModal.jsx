import { usePartialReport } from '../results/PartialReport';
import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { patientName } from '../../utils/helpers';
import { LuSquarePen } from 'react-icons/lu';
import DynamicResultInput from '../results/subcomponents/DynamicResultInput';
import './EditReportModal.css';

const choiceControls = ['select', 'radio', 'multi-select'];

export default function EditReportModal({ report, patient, isOpen, onClose, onSaved }) {
  const { updateReport, metadata, currentUser } = useApp();
  const canEditResults = ['administrator', 'pathologist', 'technician'].includes(currentUser?.role);
  const sampleTypes = Array.from(
    new Set([...(metadata?.sampleTypes || []), ...(report?.sampleType ? [report.sampleType] : [])])
  );

  const [formData, setFormData] = useState({
    status: 'Final',
    sampleType: 'Blood',
    reportedOn: '',
    collectedOn: '',
    fee: 0,
    tests: [],
  });

  const partial = usePartialReport();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (report) {
      partial.setEnabled(false);
      setReason('');
      setFormData({
        status: report.status || 'Final',
        sampleType: report.sampleType || 'Blood',
        reportedOn: report.reportedOn || '',
        collectedOn: report.collectedOn || '',
        fee: report.fee !== undefined ? report.fee : 0,
        tests: (report.tests || []).map((t) => ({
          parentPanelName: report.bookedServices?.find((service) => service.serviceId === t.bookedServiceId)?.name || t.parentPanelName,
          name: t.name || '',
          value: String(t.value ?? ''),
          optionIds: (t.selectedOptions || []).map((option) => option.id),
          unit: t.unit || '',
          range: t.range || '',
          remark: t.remark || '',
          reportItemId: t.reportItemId || '',
          resultConfig: t.resultConfig ?? (t.testType === 'document' || t.inputType === 'multiline' ? { control: 'textarea' } : undefined),
          formulaSnapshot: t.formulaSnapshot,
        })),
      });
      setError('');
    }
  }, [report, isOpen]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, submitting]);

  if (!isOpen || !report) return null;

  const finalized = report.status === 'Final';
  const canSave = !finalized || ['administrator', 'pathologist'].includes(currentUser?.role);

  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleTestValueChange = (index, field, value) => {
    setFormData((prev) => {
      const nextTests = [...prev.tests];
      nextTests[index] = { ...nextTests[index], [field]: value };
      return { ...prev, tests: nextTests };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!canSave || submitting) return;

    setSubmitting(true);
    try {
      const items = canEditResults ? formData.tests.flatMap((test, index) => {
        const original = report.tests[index];
        const remark = test.remark.trim();
        const changes = {};
        if (remark !== String(original.remark ?? '').trim()) changes.remark = remark;
        if (!test.formulaSnapshot && test.resultConfig?.control !== 'calculated') {
          if (choiceControls.includes(test.resultConfig?.control)) {
            const previousIds = (original.selectedOptions || []).map((option) => option.id);
            if (JSON.stringify(test.optionIds) !== JSON.stringify(previousIds)) changes.optionIds = test.optionIds;
          } else if (test.value.trim() !== String(original.value ?? '').trim()) {
            changes.value = test.value.trim();
          }
        }
        return Object.keys(changes).length ? [{ reportItemId: test.reportItemId, ...changes }] : [];
      }) : [];
      const submission = finalized ? await partial.prepareSubmission(report, items) : { items };
      if (!submission) return;
      await updateReport(report.backendId || report.id, {
        sampleType: formData.sampleType,
        reportedOn: formData.reportedOn.trim(),
        collectedOn: formData.collectedOn.trim(),
        ...(Number(formData.fee) !== Number(report.fee ?? 0) && { fee: Number(formData.fee) }),
        expectedVersion: report.version ?? (finalized ? 1 : undefined),
        ...submission,
        ...(finalized ? { amendFinalized: true, amendmentReason: reason.trim() } : {}),
      });
      onSaved?.();
      onClose();
    } catch (err) {
      const details = Array.isArray(err.details)
        ? err.details.map(({ path, message }) => path ? path + ': ' + message : message).join(' ') : '';
      setError(details || err.message || 'Failed to update report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-container edit-report-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="modal-header-icon">
              <LuSquarePen size={20} color="#ffffff" />
            </div>
            <div>
              <span className="modal-eyebrow">UPDATE INVESTIGATION REPORT</span>
              <h2>Edit Report: {report.number}</h2>
              <p className="modal-subtext">
                Patient: <b>{patientName(patient)}</b> ({report.patientId})
              </p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </header>

        {error && <div className="modal-error-banner">{error}</div>}

        <form onSubmit={handleSubmit} className="edit-report-form">
          {!canSave && <p>Only an administrator or pathologist can save edits to a finalized report.</p>}
          <div className="form-grid edit-report-meta-grid">
            <label>
              Report number
              <input
                type="text"
                value={report.number}
                disabled
                className="input-disabled"
              />
            </label>

            <label>
              Sample type
              <select
                name="sampleType"
                value={formData.sampleType}
                onChange={handleFieldChange}
              >
                {sampleTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Reported on
              <input
                type="text"
                name="reportedOn"
                value={formData.reportedOn}
                onChange={handleFieldChange}
                placeholder="DD/MM/YYYY"
              />
            </label>

            <label>
              Collected on
              <input
                type="text"
                name="collectedOn"
                value={formData.collectedOn}
                onChange={handleFieldChange}
                placeholder="DD/MM/YYYY"
              />
            </label>

            <label>
              Total Fee (₹)
              <input
                type="number"
                name="fee"
                min="0"
                step="0.01"
                value={formData.fee}
                onChange={handleFieldChange}
              />
            </label>
          </div>

          <fieldset className="edit-report-items-section">
            <legend>Observed Investigation Results ({formData.tests.length} tests)</legend>
            <p className="field-help" style={{ margin: '0 0 12px', fontSize: '12.5px', color: '#648b84' }}>
              Modify observed test values and clinical remarks. Reference ranges and units are pulled from catalogue.
            </p>

            <div className="table-scroll">
              <table className="app-table edit-report-table">
                <thead>
                  <tr>
                    <th>Investigation</th>
                    <th>Observed result</th>
                    <th>Unit</th>
                    <th>Reference range</th>
                    <th>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {formData.tests.map((test, index) => (
                    <tr key={test.reportItemId || index}>
                      <td>
                        <b>{test.name}</b><div>{test.parentPanelName}</div>
                      </td>
                      <td>
                        {canEditResults && (test.resultConfig || test.formulaSnapshot) ? (
                          <DynamicResultInput allowPartial test={test} value={test.value}
                            optionIds={test.optionIds}
                            onValue={(value) => handleTestValueChange(index, 'value', value)}
                            onOptions={(ids) => handleTestValueChange(index, 'optionIds', ids)} />
                        ) : <input
                          type="text"
                          value={test.value}
                          readOnly={!canEditResults}
                          onChange={(e) =>
                            handleTestValueChange(index, 'value', e.target.value)
                          }
                          placeholder="Observed value"
                          className="report-val-input"
                        />}
                      </td>
                      <td>
                        <input
                          type="text"
                          value={test.unit}
                          disabled
                          className="input-disabled"
                          title="Unit is configured in catalogue"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={test.range}
                          disabled
                          className="input-disabled"
                          title="Reference range"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={test.remark}
                          readOnly={!canEditResults}
                          onChange={(e) =>
                            handleTestValueChange(index, 'remark', e.target.value)
                          }
                          placeholder="Optional remark"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </fieldset>

          {finalized && canSave && <label>
            <span>Amendment reason <span aria-hidden="true" style={{ color: '#dc2626', fontWeight: 700 }}>*</span></span>
            <input required minLength={5} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
          </label>}
          <footer className="modal-actions">
            {finalized && canSave && partial.controls(submitting)}
            <button
              type="button"
              className="secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" disabled={submitting || !canSave}>
              {submitting ? 'Saving report...' : 'Save changes'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
