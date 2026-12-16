const id = (value) => String(value?.$oid ?? value ?? '');

export function visibleResults(report) {
  const rows = report.tests || [];
  // Legacy finals retain their approved layout.
  if (report.status !== 'Final' || !Array.isArray(report.finalResultIds)) return rows;
  const included = new Set(report.finalResultIds.map(id));
  return rows.filter((row) => included.has(id(row.reportItemId ?? row._id)) &&
    [row.value].flat().some((value) => String(value ?? '').trim()));
}

export function groupReportRows(report) {
  const sections = (report.bookedServices || []).filter((service) => id(service.serviceId)).map((service) => ({
    id: id(service.serviceId), title: service.name || 'Investigation', service, rows: [],
  }));
  const byService = new Map(sections.map((section) => [section.id, section]));
  const unresolved = { id: null, title: 'Investigation', rows: [] };
  const legacyPanels = new Map();
  visibleResults(report).forEach((row, index) => {
    let section = byService.get(id(row.bookedServiceId));
    if (!section && !id(row.bookedServiceId) && id(row.bookableTestId) && id(row.parameterDefId)) {
      const matches = sections.filter(({ service }) => id(service.bookableTestId) === id(row.bookableTestId) &&
        (service.parameterDefIds || []).some((parameter) => id(parameter) === id(row.parameterDefId)));
      if (matches.length === 1) [section] = matches;
    }
    if (!section && row.parentPanelName) {
      const title = row.parentPanelName.trim();
      const key = title.toLowerCase();
      const named = sections.filter((candidate) => candidate.title.trim().toLowerCase() === key);
      if (named.length === 1) section = named[0];
      else if (key && !named.length) {
        if (!legacyPanels.has(key)) legacyPanels.set(key, { title, rows: [] });
        section = legacyPanels.get(key);
      }
    }
    (section || unresolved).rows.push({ row, key: id(row.reportItemId) || 'legacy-' + index, index });
  });
  for (const section of [...sections, ...legacyPanels.values(), unresolved]) {
    const order = new Map((section.service?.parameterDefIds || []).map((parameter, index) => [id(parameter), index]));
    const position = ({ row }) => report.hasCustomItemOrder
      ? (Number.isFinite(row.displayOrder) ? row.displayOrder : Infinity)
      : (order.get(id(row.parameterDefId)) ?? (Number.isFinite(row.displayOrder) ? order.size + row.displayOrder : Infinity));
    section.rows.sort((a, b) => position(a) - position(b) || a.index - b.index);
  }
  return [...sections, ...legacyPanels.values(), unresolved].filter((section) => section.rows.length);
}

export function planReportPages(report) {
  const pages = groupReportRows(report).map((section, sectionIndex) => ({
    sectionIndex,
    title: report.status === 'Final' && !Array.isArray(report.finalResultIds) ? section.title
      : [...new Set([section.service?.categoryName || section.rows[0]?.row.category, section.title].filter(Boolean))].join(' : '),
    rows: section.rows,
  }));
  return pages.length ? pages : [{ sectionIndex: 0, title: 'Investigation', rows: [] }];
}

export function splitReportPage(pages, index, fittingRows = pages[index].rows.length - 1) {
  const page = pages[index];
  if (page.rows.length > 1) {
    const splitAt = Math.max(1, Math.min(fittingRows, page.rows.length - 1));
    return [...pages.slice(0, index),
      { ...page, rows: page.rows.slice(0, splitAt) },
      { ...page, rows: page.rows.slice(splitAt) },
      ...pages.slice(index + 1)];
  }
  if (!page.rows.length) return pages;
  const [entry] = page.rows;
  const row = entry.row;
  const value = String(row.resultDisplay ?? row.value ?? '');
  const remark = String(row.remark ?? '');
  if (Math.max(value.length, remark.length) < 2) return pages;
  const field = remark.length > value.length ? 'remark' : 'resultDisplay';
  const text = field === 'remark' ? remark : value;
  const middle = Math.floor(text.length / 2);
  const newline = text.lastIndexOf('\n', middle);
  const space = text.lastIndexOf(' ', middle);
  const boundary = Math.max(newline, space);
  const at = boundary > middle / 2 ? boundary + 1 : middle;
  const continuation = { ...entry, key: entry.key + '-continued', continuation: true,
    row: { ...row, resultDisplay: '', remark: '', [field]: text.slice(at) } };
  return [...pages.slice(0, index),
    { ...page, rows: [{ ...entry, row: { ...row, [field]: text.slice(0, at) } }] },
    { ...page, rows: [continuation] }, ...pages.slice(index + 1)];
}
