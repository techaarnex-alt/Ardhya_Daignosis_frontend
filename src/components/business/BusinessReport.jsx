import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { patientName } from '../../utils/helpers';
import './BusinessReport.css';

const localDateKey = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const dateKey = (value) => {
  const text = String(value || '').trim();
  const indianDate = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (indianDate) return `${indianDate[3]}-${indianDate[2]}-${indianDate[1]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  return localDateKey(text);
};

const formatDate = (value) => {
  const key = dateKey(value);
  if (!key) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(new Date(`${key}T00:00:00`));
};

const paymentDate = (report) =>
  report.paidOn || report.invoice?.paidOn || report.invoice?.updatedAt || report.createdAt || report.createdOn;

const startOfWeek = (date) => {
  const result = new Date(`${date}T00:00:00`);
  result.setDate(result.getDate() - result.getDay());
  return localDateKey(result);
};

export default function BusinessReport({ reports: propReports }) {
  const app = useApp();
  const reports = propReports || app.data.reports || [];
  const patients = app.data.patients || [];
  const today = localDateKey();
  const [period, setPeriod] = useState('daily');
  const [selectedDate, setSelectedDate] = useState(today);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);

  const patientsById = useMemo(
    () => new Map(patients.map((patient) => [patient.id, patient])),
    [patients]
  );

  const periodLabel = useMemo(() => {
    if (period === 'weekly') return `Week: ${formatDate(startOfWeek(selectedDate))} – ${formatDate(selectedDate)}`;
    if (period === 'monthly') {
      return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' })
        .format(new Date(`${selectedDate.slice(0, 7)}-01T00:00:00`));
    }
    if (period === 'custom') return `${formatDate(fromDate)} – ${formatDate(toDate)}`;
    return formatDate(selectedDate);
  }, [fromDate, period, selectedDate, toDate]);

  const paymentRows = useMemo(() => {
    const weekStart = startOfWeek(selectedDate);
    const rangeStart = fromDate <= toDate ? fromDate : toDate;
    const rangeEnd = fromDate <= toDate ? toDate : fromDate;

    return reports
      .filter((report) => Number(report.paid || 0) > 0)
      .filter((report) => {
        const paidDate = dateKey(paymentDate(report));
        if (!paidDate) return false;
        if (period === 'weekly') return paidDate >= weekStart && paidDate <= selectedDate;
        if (period === 'monthly') return paidDate.slice(0, 7) === selectedDate.slice(0, 7);
        if (period === 'custom') return paidDate >= rangeStart && paidDate <= rangeEnd;
        return paidDate === selectedDate;
      })
      .map((report) => {
        const patient = patientsById.get(report.patientId) || report.patientSnapshot;
        return {
          id: report.id,
          date: paymentDate(report),
          patient: patientName(patient) || 'Patient unavailable',
          amount: Number(report.paid || 0),
          method: report.paymentMethod || 'Cash',
          billed: Math.max(0, Number(report.fee || 0) - Number(report.discount || 0)),
        };
      })
      .sort((first, second) => dateKey(second.date).localeCompare(dateKey(first.date)));
  }, [fromDate, patientsById, period, reports, selectedDate, toDate]);

  const billed = paymentRows.reduce((sum, row) => sum + row.billed, 0);
  const received = paymentRows.reduce((sum, row) => sum + row.amount, 0);
  const balance = Math.max(0, billed - received);
  const totalCount = paymentRows.length;
  const avgBill = totalCount > 0 ? billed / totalCount : 0;
  const efficiency = billed > 0 ? `${((received / billed) * 100).toFixed(1)}%` : '0.0%';

  const handlePrint = () => window.print();

  return (
    <div className="page-container business-container">
      <header className="page-head">
        <div>
          <span className="eyebrow">BUSINESS SUMMARY</span>
        </div>
      </header>

      <section className="panel business-report-controls" aria-label="Payment report filters">
        <div className="business-period-field">
          <label htmlFor="business-period">Report period</label>
          <select id="business-period" value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="custom">Custom date range</option>
          </select>
        </div>
        {period === 'custom' ? (
          <>
            <div className="business-period-field">
              <label htmlFor="business-from-date">From date</label>
              <input id="business-from-date" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
            </div>
            <div className="business-period-field">
              <label htmlFor="business-to-date">To date</label>
              <input id="business-to-date" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
            </div>
          </>
        ) : (
          <div className="business-period-field">
            <label htmlFor="business-selected-date">{period === 'monthly' ? 'Month' : period === 'weekly' ? 'Week ending' : 'Date'}</label>
            <input
              id="business-selected-date"
              type={period === 'monthly' ? 'month' : 'date'}
              value={period === 'monthly' ? selectedDate.slice(0, 7) : selectedDate}
              onChange={(event) => setSelectedDate(period === 'monthly' ? `${event.target.value}-01` : event.target.value)}
            />
          </div>
        )}
        <button type="button" className="business-print-button" onClick={handlePrint}>Print report</button>
      </section>

      <p className="business-print-period">Payment report period: {periodLabel}</p>

      <section className="metrics business-metrics">
        <article className="business-metric-card billed">
          <span className="business-metric-label">Total billed</span>
          <b className="business-metric-value">₹{billed.toFixed(2)}</b>
          <span className="business-metric-sub">For selected payment records</span>
        </article>
        <article className="business-metric-card collected">
          <span className="business-metric-label">Collected</span>
          <b className="business-metric-value">₹{received.toFixed(2)}</b>
          <span className="business-metric-sub">Payment received</span>
        </article>
        <article className="business-metric-card balance">
          <span className="business-metric-label">Outstanding balance</span>
          <b className="business-metric-value">₹{balance.toFixed(2)}</b>
          <span className="business-metric-sub">Pending collection</span>
        </article>
      </section>

      <section className="panel business-summary-card">
        <header className="business-card-header">
          <div>
            <h2>Payment collection details</h2>
            <p className="summary-copy">{periodLabel} · Patient-wise payment received</p>
          </div>
          <span className="business-count-pill">{totalCount} Payment{totalCount === 1 ? '' : 's'}</span>
        </header>

        <div className="business-payment-table-wrap">
          <table className="business-payment-table">
            <thead>
              <tr>
                <th>S.No.</th>
                <th>Payment date</th>
                <th>Patient</th>
                <th>Amount received</th>
                <th>Payment method</th>
              </tr>
            </thead>
            <tbody>
              {paymentRows.length ? paymentRows.map((row, index) => (
                <tr key={row.id}>
                  <td>{index + 1}</td>
                  <td>{formatDate(row.date)}</td>
                  <td>{row.patient}</td>
                  <td>₹{row.amount.toFixed(2)}</td>
                  <td><span className="business-payment-method">{row.method}</span></td>
                </tr>
              )) : (
                <tr>
                  <td colSpan="5" className="business-no-payments">No payments recorded for this period.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="business-overview-stats">
          <div className="business-stat-row">
            <span>Collection Efficiency</span>
            <b>{efficiency}</b>
          </div>
          <div className="business-stat-row">
            <span>Average Bill Value</span>
            <b>₹{avgBill.toFixed(2)}</b>
          </div>
          <div className="business-stat-row">
            <span>Pending Clearance</span>
            <b style={{ color: balance > 0 ? '#ea580c' : '#16a34a' }}>
              {balance > 0 ? `₹${balance.toFixed(2)}` : 'All Cleared ✓'}
            </b>
          </div>
        </div>
      </section>
    </div>
  );
}
