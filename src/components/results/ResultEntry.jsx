import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../api';
import { normalizeReportItems } from '../../utils/reportRows';
import { patientName } from '../../utils/helpers';
import ReportList from '../reports/ReportList';
import ResultForm from './ResultForm';
import './ResultEntry.css';

export default function ResultEntry() {
  const { data, setData, finalise } = useApp();
  const [search, setSearch] = useState('');
  const [selectedReportId, setSelectedReportId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadFailure, setLoadFailure] = useState(null);

  const handleOpenPendingReport = async (report) => {
    setSelectedReportId(report.id);
    setLoadFailure(null);
    const backendId = report.backendId || report.id;
    if (!backendId) return;
    setLoading(true);
    try {
      const fresh = await api.getReport(backendId);
      if (fresh) {
        setData((current) => ({
          ...current,
          reports: current.reports.map((r) =>
            r.id === report.id || r.backendId === fresh._id
              ? {
                  ...r,
                  version: fresh.version,
                  status: fresh.status,
                  bookedServices: fresh.bookedServices ?? r.bookedServices,
                  tests: fresh.items ? normalizeReportItems(fresh.items, r.tests) : r.tests,
                }
              : r
          ),
        }));
      }
    } catch (error) {
      setLoadFailure({ reportId: report.id, message: error.message });
    } finally {
      setLoading(false);
    }
  };

  const patientsById = new Map(data.patients.map((patient) => [patient.id, patient]));
  const pendingReports = data.reports
    .filter((report) => report.status === 'Draft' || report.status === 'Pending')
    .map((report) => {
      const patient = patientsById.get(report.patientId) || report.patientSnapshot;
      return { report, patient, name: patientName(patient) };
    });
  const selected = pendingReports.find(({ report }) => report.id === selectedReportId);
  const query = search.trim().toLowerCase();
  const visibleReports = pendingReports.filter(({ report, patient, name }) =>
    [name, report.number, patient?.patientNumber || report.patientId, patient?.mobile]
      .some((value) => String(value ?? '').toLowerCase().includes(query))
  );

  return (
    <div className="page-container result-entry-container">
      <header className="page-head">
        <div>
          <span className="eyebrow">RESULT ENTRY</span>
        </div>
      </header>

      {selected ? (
        <>
          <button type="button" className="result-entry-back" onClick={() => setSelectedReportId(null)}>
            Back to pending results
          </button>
          {loadFailure?.reportId === selected.report.id && (
            <div role="alert">
              <p>{loadFailure.message}</p>
              <button type="button" onClick={() => handleOpenPendingReport(selected.report)}>Retry loading report</button>
            </div>
          )}
          {loading && <p role="status">Loading report...</p>}
          {!loading && !loadFailure && <ResultForm
            key={selected.report.id}
            report={selected.report}
            patient={selected.patient}
            onFinalise={finalise}
          />}
        </>
      ) : (
        <section className="panel result-queue">
          <div className="result-queue-header">
            <h2>Pending results ({pendingReports.length})</h2>
            <label>
              Search pending results
              <input
                type="search"
                placeholder="Patient name, ID, mobile or report number"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>
          <ReportList
            reports={visibleReports.map(({ report }) => report)}
            patients={data.patients}
            onResults={handleOpenPendingReport}
            emptyMessage={pendingReports.length ? 'No pending reports match your search.' : 'No reports waiting for results.'}
          />
        </section>
      )}
    </div>
  );
}
