import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import {
  clearBookingVisibilityScopeId,
  getBookingVisibilityScopeId,
  reportWithLocalVisibility,
  setParameterVisibility,
  transferBookingVisibilityPreferences,
} from '../src/utils/reportVisibility.js';

let values;

beforeEach(() => {
  values = new Map();
  global.window = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
    sessionStorage: {
      getItem: (key) => values.get(`session:${key}`) ?? null,
      setItem: (key, value) => values.set(`session:${key}`, String(value)),
      removeItem: (key) => values.delete(`session:${key}`),
    },
  };
});

afterEach(() => {
  delete global.window;
});

const scope = (recordId) => ({ userId: 'user-1', laboratoryId: 'lab-1', recordId });

test('keeps the opaque in-progress booking scope across a browser refresh', () => {
  const first = getBookingVisibilityScopeId();
  const afterRefresh = getBookingVisibilityScopeId();

  assert.equal(afterRefresh, first);
  clearBookingVisibilityScopeId(first);
  assert.notEqual(getBookingVisibilityScopeId(), first);
});

test('filters only locally hidden report parameters without mutating the report', () => {
  const report = {
    id: 'report-1',
    tests: [
      { name: 'Visible', bookedServiceId: 'service-1', parameterDefId: 'parameter-1' },
      { name: 'Hidden', bookedServiceId: 'service-1', parameterDefId: 'parameter-2' },
    ],
  };
  setParameterVisibility(scope('report-1'), 'service-1', 'parameter-2', false);

  const display = reportWithLocalVisibility(report, scope('report-1'));

  assert.notEqual(display, report);
  assert.deepEqual(display.tests.map(({ name }) => name), ['Visible']);
  assert.deepEqual(report.tests.map(({ name }) => name), ['Visible', 'Hidden']);
});

test('moves temporary booking preferences to the created report service IDs', () => {
  setParameterVisibility(scope('booking-1'), 'panel-1', 'parameter-1', false);
  const report = {
    id: 'report-1',
    tests: [
      {
        name: 'Calculated result',
        bookableTestId: 'panel-1',
        bookedServiceId: 'service-1',
        parameterDefId: 'parameter-1',
      },
      {
        name: 'Other result',
        bookableTestId: 'panel-1',
        bookedServiceId: 'service-1',
        parameterDefId: 'parameter-2',
      },
    ],
  };

  transferBookingVisibilityPreferences({
    userId: 'user-1',
    laboratoryId: 'lab-1',
    bookingScopeId: 'booking-1',
    report,
  });

  assert.deepEqual(
    reportWithLocalVisibility(report, scope('report-1')).tests.map(({ name }) => name),
    ['Other result']
  );
  assert.equal(reportWithLocalVisibility(report, scope('booking-1')), report);
});
