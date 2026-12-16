import Picker from '../src/components/booking/CategoryInvestigationPicker';
import React from 'react';
import { createRoot } from 'react-dom/client';
import ResultForm from '../src/components/results/ResultForm';
import ReportDocument from '../src/components/reports/ReportDocument';
import EditReportModal from '../src/components/reports/EditReportModal';
import { createReportPdf } from '../src/utils/reportPdf';

const pause = () => new Promise((done) => setTimeout(done, 120));
const root = createRoot(document.getElementById('root'));
const report = {
  id: 'synthetic', number: 'S-1', status: 'Draft', version: 1, fee: 500,
  bookedServices: [{ serviceId: 'a', name: 'Panel A', categoryName: 'Lab' }],
  tests: Array.from({ length: 20 }, (_, i) => ({
    name: 'Parameter ' + i, reportItemId: String(i), bookedServiceId: 'a',
    resultConfig: { control: 'numeric' }, value: i < 5 ? String(i) : '',
  })),
};
const patient = { id: 'synthetic', name: 'Example' };
let submitted = 0;
let requestBody;
const captureSubmission = (_, payload) => { requestBody = payload; submitted++; };
window.app = { testGroups: [], currentUser: { role: 'administrator' },
  updateReport: captureSubmission, setNotice: () => {} };
Object.assign(window.mockApi, {
  reportFormulaPreviews: async () => ({}),
  previewReportResults: async () => report.tests.map((row) => ({ ...row, _id: row.reportItemId, testNameSnapshot: row.name })),
});
const query = (selector) => document.querySelector(selector);
const check = (ok, message) => { if (!ok) throw Error(message); };
async function exercise() {
  const groups = ['A','B'].map((name) => ({ name, tests: [
    { id: name, name: 'Panel ' + name, parameters: [{ name: 'First' }, { name: 'Second' }], rate: 250 },
  ] }));
  root.render(<Picker testGroups={groups} />);
  await pause();
  query('.lab-investigations-input-box').click();
  await pause();
  for (const option of document.querySelectorAll('[role=option]')) {
    option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await pause();
  }
  check(document.querySelectorAll('[name=bookableTestIds]').length === 2, 'select both investigations');
  check(!query('input[type=checkbox]') && query('[name=fee]').value === '500', 'whole panel booking');
  root.render(<ResultForm report={report} patient={patient} onFinalise={captureSubmission} />);
  await pause();
  check(query('[role=switch]').getAttribute('aria-checked') === 'false', 'default');
  const labels = document.querySelectorAll('.result-row td b + span');
  check(labels.length === report.tests.length && [...labels].every((label) =>
    label.getBoundingClientRect().top >= label.previousElementSibling.getBoundingClientRect().bottom
  ), 'parent labels below every parameter name');
  query('[role=switch]').click();
  await pause();
  query('button[type=submit]').click();
  await pause();
  check(document.querySelectorAll('dialog[open] li').length === 15, 'warning');
  query('dialog button').click();
  await pause();
  check(submitted === 0 && !query('dialog[open]'), 'cancel');
  query('button[type=submit]').click();
  await pause();
  check(query('dialog[open]'), 'second dialog ' + query('button[type=submit]').disabled);
  query('dialog button:last-child').click();
  await pause();
  check(submitted === 1, 'confirm ' + submitted + ' ' + query('dialog').returnValue + ' ' + query('button[type=submit]').disabled);
  check(requestBody?.allowPartial === true && requestBody.expectedVersion === 1, 'partial request flag and version');
  check(requestBody.items.length === 20 && requestBody.items[0].value === '0' && requestBody.items[5].value === '', 'all reviewed inputs');
  const final = { ...report, status: 'Final', isPartial: true, finalResultIds: ['0','1','2','3','4'] };
  root.render(<EditReportModal report={final} patient={patient} isOpen onClose={() => {}} />);
  await pause();
  check(document.querySelectorAll('tbody tr').length === 20, 'all edit rows');
  const reason = query('input[minlength="5"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(reason, 'Correction');
  reason.dispatchEvent(new Event('input', { bubbles: true }));
  query('[role=switch]').click();
  await pause();
  query('button[type=submit]').click();
  await pause();
  check(query('dialog[open]'), 'edit warning');
  query('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
  await pause();
  check(submitted === 1 && !query('dialog[open]'), 'edit escape cancel');
  query('button[type=submit]').click();
  await pause();
  query('dialog button:last-child').click();
  await pause();
  check(submitted === 2 && requestBody.amendFinalized && requestBody.allowPartial === true, 'edit confirm');
  for (const without of [false, true]) {
    root.render(<ReportDocument report={final} patient={patient} withoutLetterhead={without} pdfExport />);
    await pause();
    check(document.querySelectorAll('[data-result-row]').length === 5, 'visible rows');
    check(document.body.innerText.includes('Partial Laboratory Result'), 'partial status');
    check(document.querySelectorAll('.ar-report-page').length === 1, 'one page');
    check(Boolean(query('.ar-report-watermark')) === !without, 'watermark only with letterhead');
    const blob = await createReportPdf(query('.report-stack'));
    check(blob.type === 'application/pdf' && blob.size > 1000, 'PDF');
  }
  document.body.dataset.outcome = 'PASS confirmation, cancellation, edit, pagination and both PDF modes';
}
exercise().catch((error) => { document.body.dataset.outcome = String(error); });
