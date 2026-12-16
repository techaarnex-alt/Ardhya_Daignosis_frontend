import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../api';
import { patientName } from '../../utils/helpers';
import { normalizeReportItems } from '../../utils/reportRows';
import { LuSquarePen } from 'react-icons/lu';
import ReportList from '../reports/ReportList';
import EditPatientModal from './EditPatientModal';
import EditReportModal from '../reports/EditReportModal';
import './PatientRecord.css';

export default function PatientRecord() {
  const {
    recordPatient,
    data,
    setView,
    setNewReportPatientId,
    openReport,
    getReportForEdit,
    setSelectedId,
  } = useApp();

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingReport, setEditingReport] = useState(null);
  const [serverReports, setServerReports] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const [editError, setEditError] = useState('');

  const openReportEditor = async (report) => {
    setEditError('');
    try {
      setEditingReport(await getReportForEdit(report.backendId || report.id));
    } catch (error) {
      setEditError(error.message || 'Unable to load the report for editing.');
    }
  };

  useEffect(() => {
    const id = recordPatient?.backendId || recordPatient?.id;
    if (!id) {
      setServerReports(null);
      return;
    }
    let active = true;
    setHistoryError('');
    setHistoryLoading(true);
    setServerReports(null);
    api
      .getPatient(id)
      .then((res) => {
        if (!active) return;
        if (!Array.isArray(res?.reports)) throw new Error('Unable to load report history.');
        setServerReports(
          res.reports.map((r) => ({
            id: r._id,
            backendId: r._id,
            number: r.reportNumber,
            patientId: recordPatient.id,
            patientBackendId: recordPatient.backendId,
            patientSnapshot: r.patientSnapshot,
            status: r.status,
            isPartial: r.isPartial,
            finalResultIds: r.finalResultIds,
            registeredOn: r.registeredOn,
            collectedOn: r.collectedOn,
            reportedOn: r.reportedOn,
            createdAt: r.createdAt,
            fee: Number(r.fee || 0),
            discount: Number(r.discount || 0),
            paid: Number(r.paid || 0),
            paymentMethod: r.paymentMethod || 'Cash',
            doctorId: r.doctorId || '',
            testGroups: r.testGroupNames || [],
            version: r.version,
            bookedServices: r.bookedServices || [],
            tests: normalizeReportItems(r.items || []),
          }))
        );
      })
      .catch((error) => { if (active) setHistoryError(error.message); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => {
      active = false;
    };
  }, [recordPatient?.backendId, recordPatient?.id, historyAttempt]);

  if (!recordPatient) return null;

  const patientReports =
    serverReports ||
    data.reports.filter(
      (report) =>
        report.patientId === recordPatient.id ||
        report.patientBackendId === recordPatient.backendId
    );

  return (
    <div className="page-container patient-record-container">
      <header className="page-head">
        <div>
          <span className="eyebrow">PATIENT RECORD</span>
          <h1>{patientName(recordPatient)}</h1>
          <p>
            {recordPatient.id} ·{' '}
            {recordPatient.mobile || 'No mobile number recorded'}
          </p>
        </div>
        <div className="patient-record-actions">
          <button className="secondary" onClick={() => setView('patients')}>
            Back to patients
          </button>
          <button
            type="button"
            className="edit-patient-circle-btn"
            onClick={() => setIsEditOpen(true)}
            title="Edit patient details"
            aria-label="Edit patient details"
          >
            <LuSquarePen size={20} />
          </button>
          <button
            onClick={() => {
              setNewReportPatientId(recordPatient.id);
              setView('newreport');
            }}
          >
            + Test booking
          </button>
        </div>
      </header>

      <section className="panel patient-record">
        <div>
          <span>Patient ID</span>
          <b>{recordPatient.id}</b>
        </div>
        <div>
          <span>Age / gender</span>
          <b>
            {recordPatient.age} {recordPatient.ageUnit || 'Years'} /{' '}
            {recordPatient.gender}
          </b>
        </div>
        <div>
          <span>Mobile</span>
          <b>{recordPatient.mobile || '—'}</b>
        </div>
        <div>
          <span>Sample type</span>
          <b>{recordPatient.sampleType || 'Blood'}</b>
        </div>
        <div>
          <span>Registered on</span>
          <b>{recordPatient.registeredOn || '—'}</b>
        </div>
        <div>
          <span>Collected on</span>
          <b>{recordPatient.collectedOn || '—'}</b>
        </div>
        <div>
          <span>Referred by</span>
          <b>{recordPatient.reference || 'Self'}</b>
        </div>
        <div>
          <span>Email</span>
          <b>{recordPatient.email || '—'}</b>
        </div>
        <div>
          <span>Aadhaar</span>
          <b>{recordPatient.aadhaar || '—'}</b>
        </div>
        <div>
          <span>Address</span>
          <b>{recordPatient.address || '—'}</b>
        </div>
        {recordPatient.patientHistory && (
          <div style={{ gridColumn: '1 / -1' }}>
            <span>Patient history</span>
            <b>{recordPatient.patientHistory}</b>
          </div>
        )}
        {recordPatient.onlineReportRequested && (
          <div>
            <span>Online report</span>
            <b style={{ color: '#097363' }}>Requested ✓</b>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>Report history</h2>
        {editError && <p role="alert">{editError}</p>}
        {historyLoading && <p role="status">Loading report history…</p>}
        {historyError && <div role="alert">
          <p>{historyError}</p>
          <button type="button" onClick={() => setHistoryAttempt((attempt) => attempt + 1)}>Retry</button>
        </div>}
        {!historyLoading && !historyError && <ReportList
          reports={patientReports}
          patients={data.patients}
          onOpen={openReport}
          onEdit={openReportEditor}
          onResults={(report) => {
            setSelectedId(report.id);
            setView('results');
          }}
        />}
      </section>

      {isEditOpen && (
        <EditPatientModal
          patient={recordPatient}
          isOpen={isEditOpen}
          onClose={() => setIsEditOpen(false)}
        />
      )}

      {editingReport && (
        <EditReportModal
          report={editingReport}
          patient={recordPatient}
          isOpen={Boolean(editingReport)}
          onSaved={() => setHistoryAttempt((attempt) => attempt + 1)}
          onClose={() => setEditingReport(null)}
        />
      )}
    </div>
  );
}
