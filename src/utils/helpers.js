export const testKey = (name) =>
  String(name || '')
    .trim()
    .toLowerCase();

export const categoryForTest = (name, testGroups = []) => {
  const key = testKey(name);
  const group = (testGroups || []).find((item) =>
    (item.tests || []).some((test) => testKey(typeof test === 'object' ? test.name : test) === key)
  );
  return group ? group.name : 'General';
};

export const catalogueDetails = (test = {}) => ({
  id: test.id || test.backendId || test._id || '',
  backendId: test.backendId || test._id || test.id || '',
  code: test.code || test.testCode || '',
  name: String(test.name || test.investigation || '').trim(),
  category: String(test.category || 'General').trim() || 'General',
  unit: String(test.unit || '').trim(),
  range: String(test.range || test.referenceRange || '').trim(),
  defaultResult: String(test.defaultResult || '').trim(),
  rate: Math.max(0, Number(test.rate) || 0),
  alertable: Boolean(test.alertable ?? true),
});

export const date = () =>
  new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

export const formatDisplayDate = (d = new Date()) =>
  new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d instanceof Date ? d : new Date(d));

export const makeId = (prefix, count) =>
  `${prefix}-${String(count + 1).padStart(4, '0')}`;

export const dateFromRecord = (value) => {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    const [day, month, year] = value.split('/');
    return new Date(`${year}-${month}-${day}T00:00:00`);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const isToday = (value) => {
  if (!value) return false;
  if (typeof value === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    return value === date();
  }
  const parsed = dateFromRecord(value);
  if (!parsed) return false;
  return parsed.toDateString() === new Date().toDateString();
};

export const startOfDay = (value = new Date()) => {
  const result = new Date(value);
  result.setHours(0, 0, 0, 0);
  return result;
};

export const earningsForPeriod = (reports = [], doctorId, since) =>
  (reports || []).reduce((total, report) => {
    if (report.doctorId !== doctorId) return total;
    const created = dateFromRecord(report.registeredOn || report.createdAt);
    if (!created || created < since) return total;
    const pct = Number(report.doctorPercentage ?? 0);
    return total + ((Number(report.fee) || 0) * pct) / 100;
  }, 0);

export const patientName = (patient) => {
  if (!patient) return '';
  return [patient.title, patient.name].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
};

const maleTitles = new Set(['mr.', 'shri.', 'master', 'mohd.', 'son of', 'md.']);
const femaleTitles = new Set([
  'mrs.', 'smt.', 'kumari', 'miss', 'miss.', 'wife of', 'mother of',
  'daughter of', 'ms.', 'miss./mrs.', 'selvi',
]);

export const genderForTitle = (title) => {
  const normalizedTitle = String(title || '').trim().toLowerCase();
  if (maleTitles.has(normalizedTitle)) return 'Male';
  if (femaleTitles.has(normalizedTitle)) return 'Female';
  return '';
};

export const numberFrom = (value) => {
  const match = String(value || '').match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
};

export const referralPercentage = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(100, Math.max(0, Math.round(numeric * 100) / 100));
};

export const normaliseDoctor = (doctor = {}, index = 0) => ({
  id: doctor.id || doctor._id || doctor.backendId || `doc-${index + 1}`,
  backendId: doctor.backendId || doctor._id || doctor.id || '',
  doctorCode: doctor.doctorCode || '',
  name: String(doctor.name || '').trim(),
  specialty: String(doctor.specialty || '').trim(),
  mobile: String(doctor.mobile || '').trim(),
  address: String(doctor.address || '').trim(),
  referralPercentage: referralPercentage(doctor.referralPercentage),
  earnings: doctor.earnings || {
    today: 0,
    week: 0,
    month: 0,
    total: 0,
    reportCount: 0,
    totalBilled: 0,
  },
});

export const printDocument = (name) => {
  const previous = document.title;
  document.title = name;
  try {
    window.print();
  } finally {
    window.title = previous;
    document.title = previous;
  }
};

export const sortTestsByCatalogueOrder = (items = [], testGroups = []) => {
  if (!Array.isArray(items) || items.length <= 1 || !Array.isArray(testGroups) || testGroups.length === 0) {
    return items;
  }

  const groupRankMap = new Map();
  const testRankMap = new Map();

  const sortedGroups = [...testGroups].sort((a, b) => (a.order || 999) - (b.order || 999));

  sortedGroups.forEach((group, gIdx) => {
    const gOrder = group.order !== undefined ? group.order : gIdx + 1;
    const groupNameLower = (group.name || '').toLowerCase();
    groupRankMap.set(groupNameLower, gOrder);

    const testsList = Array.isArray(group.tests) ? group.tests : [];
    const sortedTests = [...testsList].sort((a, b) => (a.order || 999) - (b.order || 999));

    sortedTests.forEach((t, tIdx) => {
      if (!t || typeof t !== 'object') return;
      const tOrder = t.order !== undefined ? t.order : tIdx + 1;
      const tId = String(t.id || t._id || '');
      const tName = (t.name || '').toLowerCase();

      if (tId) testRankMap.set(tId, { groupOrder: gOrder, testOrder: tOrder, paramOrder: 0 });
      if (tName) testRankMap.set(`name:${tName}`, { groupOrder: gOrder, testOrder: tOrder, paramOrder: 0 });

      if (Array.isArray(t.parameters)) {
        const sortedParams = [...t.parameters].sort((a, b) => (a.order || 999) - (b.order || 999));
        sortedParams.forEach((p, pIdx) => {
          const pOrder = p.order !== undefined ? p.order : pIdx + 1;
          const pId = String(p.id || p._id || '');
          const pName = (p.name || '').toLowerCase();

          if (pId) {
            testRankMap.set(`param:${pId}`, { groupOrder: gOrder, testOrder: tOrder, paramOrder: pOrder });
          }
          if (pName && !testRankMap.has(`name:${pName}`)) {
            testRankMap.set(`name:${pName}`, { groupOrder: gOrder, testOrder: tOrder, paramOrder: pOrder });
          }
        });
      }
    });
  });

  const getRank = (item, originalIdx) => {
    const itemCategoryLower = (item.categorySnapshot || item.category || '').toLowerCase();
    const catRank = groupRankMap.has(itemCategoryLower) ? groupRankMap.get(itemCategoryLower) : 9999;

    const paramId = String(item.parameterDefId || '');
    const bookableId = String(item.bookableTestId || item.testId || '');
    const nameLower = (item.testNameSnapshot || item.name || '').toLowerCase();

    if (paramId && testRankMap.has(`param:${paramId}`)) {
      return { ...testRankMap.get(`param:${paramId}`), originalIdx };
    }
    if (bookableId && testRankMap.has(bookableId)) {
      const rank = testRankMap.get(bookableId);
      return { ...rank, paramOrder: item.displayOrder || originalIdx };
    }
    if (nameLower && testRankMap.has(`name:${nameLower}`)) {
      return { ...testRankMap.get(`name:${nameLower}`), originalIdx };
    }

    return { groupOrder: catRank, testOrder: 9999, paramOrder: item.displayOrder || originalIdx, originalIdx };
  };

  return [...items]
    .map((item, idx) => ({ item, idx, rank: getRank(item, idx) }))
    .sort((a, b) => {
      if (a.rank.groupOrder !== b.rank.groupOrder) return a.rank.groupOrder - b.rank.groupOrder;
      if (a.rank.testOrder !== b.rank.testOrder) return a.rank.testOrder - b.rank.testOrder;
      if (a.rank.paramOrder !== b.rank.paramOrder) return a.rank.paramOrder - b.rank.paramOrder;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
};
