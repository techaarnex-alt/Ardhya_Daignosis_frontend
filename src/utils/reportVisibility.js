const STORAGE_PREFIX = 'aradhya.report-parameter-visibility.v1';
const BOOKING_SCOPE_SESSION_KEY = 'aradhya.report-parameter-visibility.booking-scope.v1';

const valueId = (value) => String(value?.$oid ?? value ?? '').trim();

const storage = () => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

const sessionStorage = () => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

const scopeKey = ({ userId, laboratoryId, recordId } = {}) => {
  const user = valueId(userId);
  const laboratory = valueId(laboratoryId);
  const record = valueId(recordId);
  if (!user || !laboratory || !record) return '';
  return `${STORAGE_PREFIX}:${encodeURIComponent(user)}:${encodeURIComponent(laboratory)}:${encodeURIComponent(record)}`;
};

const preferenceKey = (panelId, parameterId) => {
  const panel = valueId(panelId);
  const parameter = valueId(parameterId);
  return panel && parameter ? `${panel}:${parameter}` : '';
};

const readPreferences = (scope) => {
  const key = scopeKey(scope);
  const local = storage();
  if (!key || !local) return {};
  try {
    const parsed = JSON.parse(local.getItem(key) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const writePreferences = (scope, preferences) => {
  const key = scopeKey(scope);
  const local = storage();
  if (!key || !local) return;
  try {
    const entries = Object.entries(preferences).filter(([, visible]) => visible === false);
    if (!entries.length) local.removeItem(key);
    else local.setItem(key, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Browser storage can be unavailable or full; visibility remains usable for this render.
  }
};

export const getBookingVisibilityScopeId = () => {
  const session = sessionStorage();
  const existing = session?.getItem(BOOKING_SCOPE_SESSION_KEY);
  if (existing) return existing;
  const created = globalThis.crypto?.randomUUID
    ? `booking-${globalThis.crypto.randomUUID()}`
    : `booking-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  try {
    session?.setItem(BOOKING_SCOPE_SESSION_KEY, created);
  } catch {
    // The opaque token is only an aid to restoring an in-progress booking.
  }
  return created;
};

export const clearBookingVisibilityScopeId = (bookingScopeId) => {
  const session = sessionStorage();
  try {
    if (!bookingScopeId || session?.getItem(BOOKING_SCOPE_SESSION_KEY) === bookingScopeId) {
      session?.removeItem(BOOKING_SCOPE_SESSION_KEY);
    }
  } catch {
    // Nothing else is required after a successful report creation.
  }
};

export const getHiddenParameterIds = (scope, panelId) => {
  const panel = valueId(panelId);
  if (!panel) return new Set();
  return new Set(Object.entries(readPreferences(scope))
    .filter(([key, visible]) => visible === false && key.startsWith(`${panel}:`))
    .map(([key]) => key.slice(panel.length + 1)));
};

export const setParameterVisibility = (scope, panelId, parameterId, visible) => {
  const key = preferenceKey(panelId, parameterId);
  if (!key) return;
  const next = readPreferences(scope);
  if (visible) delete next[key];
  else next[key] = false;
  writePreferences(scope, next);
};

export const transferBookingVisibilityPreferences = ({
  userId,
  laboratoryId,
  bookingScopeId,
  report,
}) => {
  const temporaryScope = { userId, laboratoryId, recordId: bookingScopeId };
  const preferences = readPreferences(temporaryScope);
  if (!Object.keys(preferences).length || !report) return;

  const reportId = valueId(report.backendId || report.id);
  if (!reportId) return;
  const destinationScope = { userId, laboratoryId, recordId: reportId };
  const next = readPreferences(destinationScope);

  (report.tests || []).forEach((item) => {
    const sourcePanelId = valueId(item.bookableTestId || item.testId);
    const parameterId = valueId(item.parameterDefId);
    const destinationPanelId = valueId(item.bookedServiceId);
    const sourceKey = preferenceKey(sourcePanelId, parameterId);
    const destinationKey = preferenceKey(destinationPanelId, parameterId);
    if (sourceKey && destinationKey && preferences[sourceKey] === false) next[destinationKey] = false;
  });

  writePreferences(destinationScope, next);
  writePreferences(temporaryScope, {});
};

export const reportWithLocalVisibility = (report, scope) => {
  if (!report?.tests?.length) return report;
  const preferences = readPreferences(scope);
  if (!Object.values(preferences).includes(false)) return report;
  const visibleTests = report.tests.filter((item) => {
    const key = preferenceKey(item.bookedServiceId, item.parameterDefId);
    return !key || preferences[key] !== false;
  });
  return visibleTests.length === report.tests.length ? report : { ...report, tests: visibleTests };
};
