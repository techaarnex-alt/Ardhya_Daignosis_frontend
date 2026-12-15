export const WIDAL_DILUTIONS = ['20', '40', '80', '160', '320', '640'];

export const WIDAL_ROWS = [
  { parameterName: 'Widal Salmonella typhi O (TO)', label: 'S. typhi O' },
  { parameterName: 'Widal Salmonella typhi H (TH)', label: 'S. typhi H' },
  { parameterName: 'Widal Salmonella typhi A, H (AH)', label: 'S. paratyphi AH' },
  { parameterName: 'Widal Salmonella typhi B, H (BH)', label: 'S. paratyphi BH' },
];

const FORMAT = 'widal-dilution-v1';
const compatibleControls = new Set(['', 'text', 'textarea']);
const rowByName = new Map(WIDAL_ROWS.map((row) => [normalize(row.parameterName), row]));

function normalize(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function identifier(value) {
  return String(value?.$oid ?? value ?? '').trim();
}

function blankDilutions() {
  return Object.fromEntries(WIDAL_DILUTIONS.map((dilution) => [dilution, '']));
}

function validDilutions(dilutions) {
  return WIDAL_DILUTIONS.every((dilution) => ['', '+', '-'].includes(dilutions?.[dilution]));
}

export function decodeWidalValue(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value);
    if (parsed?.format !== FORMAT || !validDilutions(parsed.dilutions) ||
      !['', 'Positive', 'Negative', 'Inconclusive'].includes(parsed.interpretation)) return null;
    return {
      dilutions: Object.fromEntries(WIDAL_DILUTIONS.map((dilution) => [dilution, parsed.dilutions[dilution] || ''])),
      interpretation: parsed.interpretation,
    };
  } catch {
    return null;
  }
}

export function encodeWidalValue(dilutions, interpretation) {
  return JSON.stringify({
    format: FORMAT,
    dilutions: Object.fromEntries(WIDAL_DILUTIONS.map((dilution) => [dilution, dilutions?.[dilution] || ''])),
    interpretation: ['Positive', 'Negative', 'Inconclusive'].includes(interpretation) ? interpretation : '',
  });
}

function isTextCompatible(row) {
  return !row.formulaSnapshot && compatibleControls.has(String(row.resultConfig?.control || '').toLowerCase());
}

function isSafeStoredValue(row) {
  const value = String(row.value ?? '');
  return !value.trim() || Boolean(decodeWidalValue(value));
}

export function findWidalPanels(rows = []) {
  const groups = new Map();
  for (const row of rows) {
    const definition = rowByName.get(normalize(row.testNameSnapshot || row.name));
    const bookedServiceId = identifier(row.bookedServiceId);
    const bookableTestId = identifier(row.bookableTestId || row.testId);
    const parameterDefId = identifier(row.parameterDefId);
    if (!definition || !bookedServiceId || !bookableTestId || !parameterDefId) continue;
    const key = `${bookedServiceId}:${bookableTestId}`;
    const group = groups.get(key) || { key, bookedServiceId, bookableTestId, rows: [] };
    group.rows.push({ row, definition, parameterDefId });
    groups.set(key, group);
  }

  return [...groups.values()].flatMap((group) => {
    const labels = new Map();
    const parameterIds = new Set();
    for (const entry of group.rows) {
      if (labels.has(entry.definition.label) || parameterIds.has(entry.parameterDefId)) return [];
      labels.set(entry.definition.label, entry);
      parameterIds.add(entry.parameterDefId);
    }
    if (labels.size !== WIDAL_ROWS.length || parameterIds.size !== WIDAL_ROWS.length ||
      !WIDAL_ROWS.every((definition) => labels.has(definition.label)) ||
      ![...labels.values()].every(({ row }) => isTextCompatible(row) && isSafeStoredValue(row))) return [];
    return [{ ...group, rowsByLabel: labels }];
  });
}

export function getWidalPanelState(panel) {
  const rows = {};
  let interpretation = '';
  for (const definition of WIDAL_ROWS) {
    const entry = panel.rowsByLabel.get(definition.label);
    const saved = decodeWidalValue(entry?.row?.value) || { dilutions: blankDilutions(), interpretation: '' };
    rows[definition.label] = saved.dilutions;
    if (!interpretation && saved.interpretation) interpretation = saved.interpretation;
  }
  return { rows, interpretation };
}

export function isWidalPanelComplete(state) {
  return Boolean(state?.interpretation) && WIDAL_ROWS.every(({ label }) =>
    WIDAL_DILUTIONS.every((dilution) => ['+', '-'].includes(state?.rows?.[label]?.[dilution]))
  );
}
