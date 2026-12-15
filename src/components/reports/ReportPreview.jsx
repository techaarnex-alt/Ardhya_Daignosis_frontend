import React from 'react';
import { useApp } from '../../context/AppContext';
import ReportDocument from './ReportDocument';
import { reportWithLocalVisibility } from '../../utils/reportVisibility';

export default function ReportPreview() {
  const {
    selected,
    selectedPatient,
    labProfile,
    reportPrintMode,
    reportPrintOption,
    setReportPrintOption,
    setReportPrintMode,
    reportPdfMode,
    isGeneratingReportPdf,
    shareReportPdf,
    setView,
    currentUser,
  } = useApp();

  const reportForDisplay = selected && reportWithLocalVisibility(selected, {
    userId: currentUser?._id || currentUser?.id || '',
    laboratoryId: labProfile?.id || currentUser?.laboratory?._id || currentUser?.laboratory?.id || '',
    recordId: selected.backendId || selected.id || '',
  });

  if (!selected || !selectedPatient) {
    return (
      <div className="panel empty" style={{ margin: '20px auto', maxWidth: '600px', textAlign: 'center' }}>
        <p>No report selected for preview.</p>
        <button onClick={() => setView('reports')}>Back to reports</button>
      </div>
    );
  }

  return (
    <div className="page-container preview-container">
      <header className="page-head preview-head">
        <div>
          <span className="eyebrow">REPORT PREVIEW</span>
          <h1>{selected.number}</h1>
          <p>Choose a report print format.</p>
        </div>
        <div>
          <button className="secondary" onClick={() => setView('reports')}>
            Back to reports
          </button>
          <div className="report-print-control">
            <select
              aria-label="Letterhead print option"
              value={reportPrintOption}
              onChange={(event) => setReportPrintOption(event.target.value)}
            >
              <option value="with">With letterhead</option>
              <option value="without">Without letterhead</option>
            </select>
            <button onClick={() => setReportPrintMode(reportPrintOption)}>
              Print report
            </button>
            <button
              className="secondary"
              type="button"
              disabled={isGeneratingReportPdf}
              onClick={shareReportPdf}
            >
              {isGeneratingReportPdf ? 'Generating PDF…' : 'Share PDF'}
            </button>
          </div>
        </div>
      </header>

      <ReportDocument
        report={reportForDisplay}
        patient={selectedPatient}
        labProfile={labProfile}
        withoutLetterhead={
          reportPrintOption === 'without' ||
          reportPrintMode === 'without' ||
          reportPdfMode === 'without'
        }
        pdfExport={reportPdfMode !== null}
      />
    </div>
  );
}
