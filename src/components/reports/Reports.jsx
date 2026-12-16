import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import ReportList from './ReportList';
import EditReportModal from './EditReportModal';
import './Reports.css';

export default function Reports() {
  const { finalReports, data, openReport, getReportForEdit, setNotice } = useApp();
  const [editingReport, setEditingReport] = useState(null);

  const editingPatient = editingReport
    ? data.patients.find(
        (p) => p.id === editingReport.patientId || p.backendId === editingReport.patientId
      )
    : null;

  return (
    <div className="page-container reports-container">
      <header className="page-head">
        <div>
          <span className="eyebrow">REPORTS</span>
        </div>
      </header>
      <section className="panel reports-panel">
        <ReportList
          reports={finalReports}
          patients={data.patients}
          onOpen={openReport}
          onEdit={async (report) => {
            try {
              setEditingReport(await getReportForEdit(report.backendId || report.id));
            } catch (error) {
              setNotice({ type: 'error', message: error.message });
            }
          }}
        />
      </section>

      {editingReport && (
        <EditReportModal
          report={editingReport}
          patient={editingPatient}
          isOpen={Boolean(editingReport)}
          onClose={() => setEditingReport(null)}
        />
      )}
    </div>
  );
}
