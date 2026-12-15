import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeWidalValue, encodeWidalValue, findWidalPanels, getWidalPanelState, isWidalPanelComplete } from '../src/utils/widal.js';

const rows = [
  ['Widal Salmonella typhi O (TO)', 'one'],
  ['Widal Salmonella typhi H (TH)', 'two'],
  ['Widal Salmonella typhi A, H (AH)', 'three'],
  ['Widal Salmonella typhi B, H (BH)', 'four'],
].map(([name, parameterDefId]) => ({ name, parameterDefId, bookedServiceId: 'service-1', bookableTestId: 'panel-1', value: '' }));

test('recognises only four distinct Widal rows from one booked service and parent test', () => {
  const [panel] = findWidalPanels(rows);
  assert.equal(panel.rowsByLabel.size, 4);
  assert.deepEqual(findWidalPanels([...rows, { ...rows[0], bookedServiceId: 'different-service' }]), [panel]);
  assert.equal(findWidalPanels(rows.map((row, index) => ({ ...row, parameterDefId: index ? row.parameterDefId : 'two' }))).length, 0);
  assert.equal(findWidalPanels(rows.map((row) => ({ ...row, bookedServiceId: '' }))).length, 0);
  assert.equal(findWidalPanels(rows.map((row) => ({ ...row, resultConfig: { control: 'numeric' } }))).length, 0);
  assert.equal(findWidalPanels(rows.map((row, index) => ({ ...row, value: index ? '' : 'legacy result' }))).length, 0);
});

test('round-trips all six Widal dilutions and the interpretation without loss', () => {
  const encoded = encodeWidalValue({ 20: '+', 40: '-', 80: '', 160: '+', 320: '-', 640: '+' }, 'Positive');
  assert.deepEqual(decodeWidalValue(encoded), {
    dilutions: { 20: '+', 40: '-', 80: '', 160: '+', 320: '-', 640: '+' },
    interpretation: 'Positive',
  });
  const [panel] = findWidalPanels(rows.map((row) => ({ ...row, value: encoded })));
  assert.equal(getWidalPanelState(panel).interpretation, 'Positive');
  assert.equal(isWidalPanelComplete(getWidalPanelState(panel)), false);
});
