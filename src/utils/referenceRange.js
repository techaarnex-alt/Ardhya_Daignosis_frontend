const NUMBER = '[-+]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?|[-+]?\\.\\d+';
const numeric = new RegExp('^(?:' + NUMBER + ')$');
const interval = new RegExp('^(' + NUMBER + ')\\s*(?:[-–—]|to)\\s*(' + NUMBER + ')$', 'i');
const threshold = new RegExp('^(<=|>=|<|>|≤|≥|below|above)\\s*(' + NUMBER + ')$', 'i');
const numberFrom = (value) => {
  const text = String(value ?? '').trim().replace(/\u2212/g, '-');
  return numeric.test(text) ? Number(text.replace(/,/g, '')) : null;
};

const normalizeBinaryResult = (value) => String(value ?? '').trim().toLowerCase().replace(/^non[ -]?reactive$/, 'non-reactive');

const qualitativeOptions = (range, inputType) => {
  const text = String(range ?? '').trim().toLowerCase();
  if (/^(?:non[- ]reactive|reactive)(?:\s*\/\s*(?:non[- ]reactive|reactive))?$/.test(text)) {
    return ['Non-reactive', 'Reactive'];
  }
  if (/^(?:negative|positive)(?:\s*\/\s*(?:negative|positive))?$/.test(text) ||
      /^positive\s+[\u2013\u2014-].*\/\s*negative$/.test(text) || (!text && inputType === 'qualitative')) {
    return ['Negative', 'Positive'];
  }
  return [];
};

const sexFrom = (value) => {
  const sex = String(value ?? '').trim().toLowerCase();
  return sex === 'male' || sex === 'm' ? 'male' : sex === 'female' || sex === 'f' ? 'female' : '';
};

/**
 * Selects an already-configured sex-specific segment from a catalogue range.
 * Ranges without an explicit Male/Female (or M/F) label are deliberately left
 * intact, so common ranges continue to work exactly as configured.
 */
const getReferenceRangeSelection = (range, gender) => {
  const source = String(range ?? '').trim();
  // Full labels may omit punctuation ("Male 13–17"); abbreviated M/F
  // labels require a delimiter so unrelated notation such as "F / PP" is
  // never mistaken for a sex-specific range.
  const matches = [...source.matchAll(/\b(male|female)\b\s*(?::|=|-)?\s*|\b(m|f)\b\s*(?::|=|-)\s*/gi)];
  if (!matches.length) {
    return { range: source, displayRange: source, reviewRequired: false, sexSpecific: false };
  }

  const sections = new Map();
  matches.forEach((match, index) => {
    const label = sexFrom(match[1] || match[2]);
    const end = index + 1 < matches.length ? matches[index + 1].index : source.length;
    const value = source.slice(match.index + match[0].length, end)
      .replace(/[;·\\/]+\s*$/, '')
      .trim();
    if (label && value) sections.set(label, value);
  });

  const sex = sexFrom(gender);
  const selected = sex && sections.get(sex);
  if (selected) {
    return { range: selected, displayRange: selected, reviewRequired: false, sexSpecific: true };
  }
  return { range: '', displayRange: 'Review required', reviewRequired: true, sexSpecific: true };
};

const getResultFlag = (value, range, alertable = true, gender) => {
  if (alertable === false) return '';
  let reference = getReferenceRangeSelection(range, gender).range.replace(/\u2212/g, '-');
  const qualitative = qualitativeOptions(reference);
  if (qualitative.length) {
    const normalize = (text) => String(text ?? '').trim().toLowerCase().replace(/non[ -]reactive/g, 'non-reactive');
    const expected = normalize(reference);
    const observed = normalize(value);
    return qualitative.some((option) => normalize(option) === expected) &&
      qualitative.some((option) => normalize(option) === observed) && observed !== expected ? 'A' : '';
  }

  const observed = numberFrom(value);
  if (!Number.isFinite(observed)) return '';
  // A single trailing unit or parenthetical note is supported. Multiple rules stay unclassified.
  reference = reference.replace(/\s*\([^()]*\)\s*$/, '').replace(/\s*%$/, '').trim();
  const bounds = reference.match(interval);
  if (bounds) {
    const low = numberFrom(bounds[1]);
    const high = numberFrom(bounds[2]);
    return low > high ? '' : observed < low ? 'L' : observed > high ? 'H' : '';
  }
  const limit = reference.match(threshold);
  if (!limit) return '';
  const operator = limit[1].toLowerCase();
  const boundary = numberFrom(limit[2]);
  if (operator === '<' || operator === 'below') return observed >= boundary ? 'H' : '';
  if (operator === '<=' || operator === '\u2264') return observed > boundary ? 'H' : '';
  if (operator === '>' || operator === 'above') return observed <= boundary ? 'L' : '';
  return observed < boundary ? 'L' : '';
};

export { getReferenceRangeSelection, getResultFlag, qualitativeOptions, normalizeBinaryResult };
