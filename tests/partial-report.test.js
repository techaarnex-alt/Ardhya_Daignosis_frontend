import test from 'node:test';
import assert from 'node:assert/strict';
import { planReportPages, visibleResults, splitReportPage } from '../src/utils/reportPagination.js';
import { reportItemPayload, normalizeReportItems } from '../src/utils/reportRows.js';

test('filter before grouping, headings, pagination and PDF capture, without changing edit state', () => {
  const tests = normalizeReportItems(Array.from({ length: 20 }, (_, i) => ({
    _id: String(i), value: i < 5 ? i : ' ', testNameSnapshot: 'Same', bookedServiceId: String(Math.floor(i / 4)),
  })));
  const report = { tests, status: 'Final', finalResultIds: ['0', '1', '2', '3', '4', '5'],
    bookedServices: ['0','1','2','3','4'].map((serviceId) => ({ serviceId, name: 'Panel ' + serviceId, categoryName: 'Lab' })) };
  const pages = planReportPages(report);
  assert.deepEqual(pages.map((page) => page.title), ['Lab : Panel 0', 'Lab : Panel 1']);
  assert.equal(splitReportPage(pages, 0, 2).flatMap((page) => page.rows).length, 5);
  assert.equal(visibleResults(report)[0].value, 0);
  assert.equal(report.tests.length, 20);
  assert.equal(visibleResults({ ...report, status: 'Draft' }).length, 20);
  assert.equal(visibleResults({ ...report, finalResultIds: undefined }).length, 20);
  assert.equal(reportItemPayload({ ...tests[0], value: '' }).value, '');
  assert.deepEqual(reportItemPayload({ ...tests[1], optionIds: [] }).optionIds, []);
});
