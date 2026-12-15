import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
} from 'react';
import { api } from '../api';
import { subscribeToSession } from '../apiClient';
import { EMPTY_LAB_PROFILE } from '../constants';
import { normalizeReportItems, reportItemPayload } from '../utils/reportRows';
import { createReportPdf, waitForReportPages } from '../utils/reportPdf';
import { clearBookingVisibilityScopeId, transferBookingVisibilityPreferences } from '../utils/reportVisibility';
import { useReportReadyNotifications } from './useReportReadyNotifications';
import {
  normaliseDoctor,
  patientName,
  date,
  isToday,
  printDocument,
} from '../utils/helpers';

export const AppContext = createContext(null);

const EMPTY_DATA = {
  patients: [],
  reports: [],
  doctors: [],
  tests: [],
};

const EMPTY_METADATA = {
  sampleTypes: [],
  paymentMethods: [],
  reportStatuses: [],
  invoiceStatuses: [],
  ageUnits: [],
  genders: [],
  titles: [],
  testTypes: [],
  roles: [],
};

const reportNotificationRoles = ['administrator', 'receptionist', 'technician', 'pathologist'];

const formatIndianDate = (value) => {
  if (!value) return date();
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return date();
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed);
};

export const mapLabProfile = (lab) => {
  if (!lab) return EMPTY_LAB_PROFILE;
  return {
    id: lab._id || lab.id || '',
    code: lab.code || '',
    name: lab.name || '',
    tagline: lab.tagline || '',
    address: lab.address || '',
    phones: Array.isArray(lab.phones) ? lab.phones : [],
    email: lab.email || '',
    certificateNumber: lab.medicalCertificate || lab.certificateNumber || '',
    medicalCertificate: lab.medicalCertificate || lab.certificateNumber || '',
    registrationDetails: lab.registrationDetails || '',
    registrationAuthority: lab.registrationDetails || lab.registrationAuthority || '',
    services: Array.isArray(lab.services) ? lab.services : [],
    signatory: {
      name: lab.signatory?.name || '',
      degrees: lab.signatory?.degrees || '',
      designation: lab.signatory?.designation || '',
    },
    authorisedSignatory: lab.authorisedSignatory || '',
    technicians: Array.isArray(lab.technicians) ? lab.technicians : [],
    letterheadAssetUrl: lab.letterheadAssetUrl || '',
    watermarkAssetUrl: lab.watermarkAssetUrl || '',
  };
};

const mapTestGroup = (g, idx) => ({
  id: (g.name || `group-${idx + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  backendId: g._id,
  name: g.name,
  order: g.order !== undefined ? g.order : idx + 1,
  description: g.description,
  category: g.category,
  catalogTests: Array.isArray(g.tests) ? g.tests : [],
  recordType: g.recordType || 'catalog_category',
  tests:
    Array.isArray(g.tests) && g.tests.length
      ? g.tests
      : g.testNames && g.testNames.length
      ? g.testNames
      : Array.isArray(g.testIds)
      ? g.testIds.map((t) => (typeof t === 'object' && t ? t.name : t))
      : [],
  testObjects: Array.isArray(g.testIds) ? g.testIds : [],
  panels: Array.isArray(g.panels) ? g.panels : [],
  rawGroup: g,
});

const mapBackendPatient = (p) => ({
  id: p.patientNumber || p._id,
  backendId: p._id,
  patientNumber: p.patientNumber || '',
  title: p.title || '',
  name: p.name,
  age: p.age,
  ageUnit: p.ageUnit || 'Years',
  gender: p.gender,
  mobile: p.mobile || '',
  email: p.email || '',
  aadhaar: p.aadhaar || '',
  patientHistory: p.patientHistory || '',
  onlineReportRequested: Boolean(p.onlineReportRequested),
  doctorId: p.doctorId?._id || p.doctorId || '',
  reference: p.doctorId?.name || 'Self',
  address: p.address || '',
  sampleType: p.sampleType || 'Blood',
  registeredOn: p.registeredOn || formatIndianDate(p.createdAt),
  collectedOn: p.collectedOn || '',
  createdAt: p.createdAt,
});

const mapBackendReport = (r) => {
  const reportFee = Number(r.fee || 0);
  const reportDiscount = Number(r.discount || 0);
  const reportPaid = Number(r.paid || 0);
  const reportDue = Math.max(0, reportFee - reportDiscount - reportPaid);

  return {
    id: r._id,
    backendId: r._id,
    number: r.reportNumber,
    patientId: r.patientSnapshot?.patientNumber || r.patientId?._id || r.patientId,
    patientBackendId: r.patientId?._id || (typeof r.patientId === 'string' ? r.patientId : ''),
    patientSnapshot: r.patientSnapshot,
    status: r.status,
    createdOn: formatIndianDate(r.createdAt),
    registeredOn: r.registeredOn || formatIndianDate(r.createdAt),
    collectedOn: r.collectedOn || '',
    createdAt: r.createdAt,
    reportedOn: r.reportedOn || '',
    finalisedAt: r.finalisedAt || null,
    sampleType: r.sampleType || r.patientSnapshot?.sampleType || 'Blood',
    fee: reportFee,
    discount: reportDiscount,
    paid: reportPaid,
    paymentMethod: r.paymentMethod || 'Cash',
    paidOn: r.paidOn || '',
    isCollected: Boolean(r.invoice?.status === 'Paid' || (reportPaid > 0 && reportDue === 0)),
    doctorId: r.doctorId || '',
    doctorSnapshot: r.doctorSnapshot || null,
    doctorPercentage: r.doctorSnapshot?.referralPercentage || 0,
    testGroups: r.testGroupNames || [],
    version: r.version,
    bookedServices: r.bookedServices || [],
    invoice: r.invoice || null,
    hasCustomItemOrder: Boolean(r.hasCustomItemOrder),
    tests: normalizeReportItems(r.items || []),
  };
};

const mergeCatalogueItems = (fetchedTests = [], fetchedGroups = []) => {
  const byName = new Map();

  for (const t of Array.isArray(fetchedTests) ? fetchedTests : []) {
    const key = String(t.name || t.investigation || '').trim().toLowerCase();
    if (!key) continue;
    byName.set(key, {
      id: t._id,
      backendId: t._id,
      code: t.code || t.testCode || '',
      name: t.name || t.investigation,
      investigation: t.investigation || t.name,
      category: t.category || 'General',
      unit: t.unit || '',
      range: t.referenceRange || t.range || '',
      rate: t.rate !== undefined ? Number(t.rate) : Number(t.pricing?.mrp || t.pricing?.net || 0),
      alertable: t.alertable !== false,
      method: t.method || '',
      sampleInstructions: t.sampleInstructions || '',
    });
  }

  for (const g of Array.isArray(fetchedGroups) ? fetchedGroups : []) {
    for (const t of Array.isArray(g.testIds) ? g.testIds : []) {
      if (!t || typeof t !== 'object') continue;
      const key = String(t.name || '').trim().toLowerCase();
      if (!key || byName.has(key)) continue;
      byName.set(key, {
        id: t._id,
        backendId: t._id,
        name: t.name,
        category: t.category || g.category || g.name || 'General',
        unit: t.unit || '',
        range: t.referenceRange || '',
        rate: Number(t.rate || 0),
        alertable: t.alertable !== false,
      });
    }
  }

  return Array.from(byName.values());
};

const fetchDraftReports = async () => {
  const reports = [];
  const limit = 100;
  for (let page = 1; ; page += 1) {
    const rows = await api.getReports({ status: 'Draft', page, limit });
    reports.push(...rows);
    if (rows.length < limit) return reports;
  }
};

const SCREEN_RESOURCES = {
  dashboard: ['stats', 'reports', 'patients'],
  patients: ['patients', 'doctors'],
  patientrecord: ['patients', 'doctors'],
  newreport: ['patients', 'doctors', 'catalogue'],
  results: ['patients', 'reports', 'drafts'],
  billing: ['patients', 'reports'],
  reports: ['patients', 'reports'],
  doctors: ['doctors', 'reports'],
  business: ['summary'],
  profile: ['lab'],
  preview: ['lab'],
  invoice: ['lab'],
};

const RESOURCE_FRESHNESS_MS = 30_000;

export function AppProvider({ children }) {
  const getInitialView = () => {
    try {
      const pathname = window.location.pathname;
      if (pathname.startsWith('/test-catalogue') || pathname.startsWith('/tests')) return 'tests';
      if (pathname.startsWith('/patients')) return 'patients';
      if (pathname.startsWith('/billing')) return 'billing';
      if (pathname.startsWith('/results')) return 'results';
      if (pathname.startsWith('/reports')) return 'reports';
      if (pathname.startsWith('/doctors')) return 'doctors';
      if (pathname.startsWith('/business')) return 'business';
      if (pathname.startsWith('/profile')) return 'profile';
      if (pathname.startsWith('/setting')) return 'setting';
      if (pathname.startsWith('/newreport')) return 'newreport';
    } catch {}
    return 'dashboard';
  };

  const [data, setData] = useState(EMPTY_DATA);
  const [view, setView] = useState(getInitialView);
  const [selectedId, setSelectedId] = useState(null);
  const [invoiceId, setInvoiceId] = useState(null);
  const [patientRecordId, setPatientRecordId] = useState(null);
  const [newReportPatientId, setNewReportPatientId] = useState('');
  const [newReportDoctorId, setNewReportDoctorId] = useState('');
  const [bookingFee, setBookingFee] = useState(0);
  const [testBookingLoading, setTestBookingLoading] = useState(false);
  const [bookingPickerKey, setBookingPickerKey] = useState(0);
  const [registrationGender, setRegistrationGender] = useState('');
  const [reportPrintMode, setReportPrintMode] = useState(null);
  const [reportPrintOption, setReportPrintOption] = useState('with');
  const [reportPdfMode, setReportPdfMode] = useState(null);
  const [isGeneratingReportPdf, setIsGeneratingReportPdf] = useState(false);
  const [patientSearch, setPatientSearch] = useState('');
  const registrationRef = useRef(null);
  const [notice, setNotice] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [authNoticeType, setAuthNoticeType] = useState('error');
  const [loginError, setLoginError] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);
  const [bootstrapError, setBootstrapError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);
  const [screenErrors, setScreenErrors] = useState({});
  const [loggedIn, setLoggedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [labProfile, setLabProfile] = useState(EMPTY_LAB_PROFILE);
  const [metadata, setMetadata] = useState(EMPTY_METADATA);
  const [dashboardStats, setDashboardStats] = useState({ metrics: null, recentReports: [] });
  const [billingSummary, setBillingSummary] = useState(null);
  const [testGroups, setTestGroups] = useState([]);

  const [bookingTests, setBookingTests] = useState([]);
  const screenRequests = useRef(new Map());
  const sessionRequest = useRef(null);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => !prev);
  };

  const canViewReportNotifications = Boolean(
    loggedIn && !sessionExpired && currentUser?.role && reportNotificationRoles.includes(currentUser.role)
  );
  const reportReady = useReportReadyNotifications(
    canViewReportNotifications && view === 'dashboard',
    currentUser?._id || currentUser?.id
  );

  // Restore the session before protected screens begin loading.
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        sessionRequest.current ??= Promise.allSettled([
          api.getLaboratory(),
          api.getMetadata(),
          api.restoreSession(),
        ]);
        const [labRes, metaRes, meRes] = await sessionRequest.current;
        if (active) sessionRequest.current = null;

        if (!active) return;

        if (labRes.status === 'fulfilled' && labRes.value) {
          setLabProfile(mapLabProfile(labRes.value));
        }

        if (metaRes.status === 'fulfilled' && metaRes.value) {
          setMetadata({ ...EMPTY_METADATA, ...metaRes.value });
        }

        if (meRes.status === 'fulfilled' && meRes.value) {
          const fetchedMe = meRes.value;
          setCurrentUser(fetchedMe);
          if (fetchedMe.laboratory) {
            setLabProfile(mapLabProfile(fetchedMe.laboratory));
          }
          setLoggedIn(true);
        } else {
          if (meRes.status === 'rejected') setBootstrapError(meRes.reason.message);
          setCurrentUser(null);
          setLoggedIn(false);
        }
      } finally {
        if (active) setAuthChecked(true);
      }
    };
    bootstrap();
    return () => {
      active = false;
    };
  }, [bootstrapAttempt]);

  useEffect(() => {
    const handlePopState = () => {
      const pathname = window.location.pathname;
      if (pathname.startsWith('/test-catalogue') || pathname.startsWith('/tests')) {
        setView('tests');
      } else if (pathname.startsWith('/patients')) {
        setView('patients');
      } else if (pathname.startsWith('/billing')) {
        setView('billing');
      } else if (pathname.startsWith('/results')) {
        setView('results');
      } else if (pathname.startsWith('/reports')) {
        setView('reports');
      } else if (pathname.startsWith('/doctors')) {
        setView('doctors');
      } else if (pathname.startsWith('/business')) {
        setView('business');
      } else if (pathname.startsWith('/profile')) {
        setView('profile');
      } else if (pathname.startsWith('/setting')) {
        setView('setting');
      } else if (pathname.startsWith('/newreport')) {
        setView('newreport');
      } else if (pathname === '/' || pathname === '/dashboard') {
        setView('dashboard');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (newReportPatientId) {
      const patient = data.patients.find(
        (p) => p.id === newReportPatientId || p.backendId === newReportPatientId
      );
      if (patient) {
        setNewReportDoctorId(patient.doctorId || '');
      }
    } else {
      setNewReportDoctorId('');
    }
  }, [newReportPatientId, data.patients]);

  const save = (next) => {
    setData(next);
  };

  const loadResource = (key, fetchData, applyData, force = false) => {
    const requests = screenRequests.current;
    const cached = requests.get(key);
    if (cached?.promise) return cached.promise;
    if (!force && cached && Date.now() - cached.loadedAt < RESOURCE_FRESHNESS_MS) {
      return Promise.resolve();
    }

    const entry = { promise: null, loadedAt: 0 };
    setScreenErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
    requests.set(key, entry);
    const isCurrent = () => screenRequests.current === requests && requests.get(key) === entry;
    entry.promise = Promise.resolve()
      .then(() => isCurrent() && fetchData(isCurrent))
      .then((result) => {
        if (!isCurrent()) return;
        applyData(result);
        entry.loadedAt = Date.now();
      })
      .catch((error) => {
        if (!isCurrent()) return;
        requests.delete(key);
        setScreenErrors((previous) => ({ ...previous, [key]: error.message || 'Unable to load data.' }));
      })
      .finally(() => {
        entry.promise = null;
      });
    return entry.promise;
  };

  const updateList = (key, rows) => setData((current) => ({ ...current, [key]: rows }));

  const loadReports = (force = false) => loadResource(
    'reports',
    () => api.getReports({ limit: 100 }),
    (rows) => {
      updateList('reports', rows.map(mapBackendReport));
      screenRequests.current.delete('drafts');
    },
    force
  );

  const loadScreen = () => {
    const requests = screenRequests.current;
    const loaders = {
      patients: () => loadResource('patients', () => api.getPatients({ limit: 100 }),
        (rows) => updateList('patients', rows.map(mapBackendPatient))),
      doctors: () => loadResource('doctors', () => api.getDoctors({ limit: 100 }),
        (rows) => updateList('doctors', rows.map(normaliseDoctor))),
      reports: loadReports,
      drafts: async () => {
        await loadReports();
        if (screenRequests.current !== requests) return;
        await loadResource('drafts', fetchDraftReports, (rows) => {
          const drafts = rows.map(mapBackendReport);
          const draftIds = new Set(drafts.map((report) => report.id));
          setData((current) => ({
            ...current,
            reports: [
              ...current.reports.filter((report) => report.status !== 'Draft' && !draftIds.has(report.id)),
              ...drafts,
            ],
          }));
        });
      },
      catalogue: () => loadResource('catalogue', async (isCurrent) => {
        setTestBookingLoading(true);
        try {
          return await Promise.all([api.getTests({ limit: 1500 }), api.getTestGroups()]);
        } finally {
          if (isCurrent()) setTestBookingLoading(false);
        }
      }, ([tests, groups]) => {
        setBookingTests(tests);
        setTestGroups(groups.map(mapTestGroup));
        updateList('tests', mergeCatalogueItems(tests, groups));
      }),
      lab: () => loadResource('lab', () => api.getLaboratory(), (lab) => setLabProfile(mapLabProfile(lab))),
      stats: () => loadResource('stats', () => api.getDashboardStats(), setDashboardStats),
      summary: () => loadResource('summary', () => api.getBillingSummary(), setBillingSummary),
    };

    return Promise.all((SCREEN_RESOURCES[view] || []).map((key) => loaders[key]()));
  };

  const syncWithBackend = () => loadReports(true);

  const invalidateMetrics = () => {
    screenRequests.current.delete('stats');
    screenRequests.current.delete('summary');
  };

  useEffect(() => {
    if (loggedIn && !sessionExpired) loadScreen();
  }, [view, loggedIn, sessionExpired]);

  // Helper: resolve patient from state or snapshot
  const resolvePatientForReport = (report) => {
    if (!report) return null;
    const match = data.patients.find(
      (patient) =>
        patient.id === report.patientId ||
        patient.backendId === report.patientBackendId ||
        patient.backendId === report.patientId
    );
    if (match) return match;
    if (report.patientSnapshot) {
      return {
        id: report.patientSnapshot.patientNumber || report.patientId,
        backendId: report.patientBackendId || '',
        patientNumber: report.patientSnapshot.patientNumber || '',
        title: report.patientSnapshot.title || '',
        name: report.patientSnapshot.name || '',
        age: report.patientSnapshot.age || '',
        ageUnit: report.patientSnapshot.ageUnit || 'Years',
        gender: report.patientSnapshot.gender || '',
        mobile: report.patientSnapshot.mobile || '',
        address: report.patientSnapshot.address || '',
        sampleType: report.patientSnapshot.sampleType || report.sampleType || '',
        registeredOn: report.registeredOn || '',
      };
    }
    return null;
  };

  // Computed metrics backed by /api/v1/dashboard/stats
  const selected = data.reports.find((report) => report.id === selectedId) || null;
  const selectedPatient = resolvePatientForReport(selected);
  const invoiceReport = data.reports.find((report) => report.id === invoiceId) || null;
  const invoicePatient = resolvePatientForReport(invoiceReport);
  const recordPatient =
    data.patients.find(
      (patient) => patient.id === patientRecordId || patient.backendId === patientRecordId
    ) || null;

  const finalReports = data.reports.filter((report) => report.status === 'Final');
  const metrics = dashboardStats?.metrics;

  const totalPatients = metrics?.registeredPatients ?? data.patients.length;
  const todayPatients = metrics?.todayPatients ?? data.patients.filter((p) =>
    isToday(p.registeredOn || p.createdOn || p.createdAt)
  ).length;
  const todayBookings = metrics?.todayBookings ?? data.reports.filter((r) =>
    isToday(r.registeredOn || r.createdOn || r.createdAt)
  ).length;
  const pendingReports = metrics?.draftReports ?? data.reports.filter(
    (report) => report.status === 'Draft' || report.status === 'Pending'
  ).length;
  const todayRevenue = metrics?.todayRevenue ?? 0;
  const todayRelease = metrics?.todayRelease ?? data.reports.filter(
    (r) =>
      (r.status === 'Final' || r.status === 'Completed') &&
      isToday(r.finalisedAt || r.createdOn || r.createdAt)
  ).length;

  const recentStatReport = dashboardStats?.recentReports?.[0];
  const latestReport = recentStatReport
    ? {
        id: recentStatReport._id,
        number: recentStatReport.reportNumber,
        patientId:
          recentStatReport.patientSnapshot?.patientNumber ||
          recentStatReport.patientId?.patientNumber ||
          recentStatReport.patientId?._id,
        patientSnapshot: recentStatReport.patientSnapshot,
      }
    : (data.reports.length > 0 ? data.reports[0] : null);

  const latestPatient = latestReport
    ? resolvePatientForReport(latestReport)
    : null;

  const catalogue = data.tests;

  const chosenInvestigations = (form) => {
    const individuallySelected = form.getAll('tests').map((t) => String(t).trim()).filter(Boolean);
    const bookableTestIds = form.getAll('bookableTestIds').map((id) => String(id).trim()).filter(Boolean);
    const selectedGroupIds = form.getAll('testGroups').map((g) => String(g).trim()).filter(Boolean);

    const panelTests = testGroups
      .filter((group) => group.recordType === 'panel' && (selectedGroupIds.includes(group.id) || selectedGroupIds.includes(group.name)))
      .flatMap((group) => (group.tests || []).map((t) => (typeof t === 'string' ? t : t.name)));

    const allNames = Array.from(new Set([...individuallySelected, ...panelTests]));
    const resolvedTests = [];
    const seen = new Set();

    const extractRateAndMeta = (t, groupName = 'General') => {
      let rate = t.rate !== undefined && t.rate !== null ? Number(t.rate) : 0;
      let unit = t.unit || '';
      let range = t.referenceRange || t.range || '';

      if (Array.isArray(t.parameters) && t.parameters.length > 0) {
        const pWithRate = t.parameters.find(
          (p) => p && p.rate !== undefined && p.rate !== null && Number(p.rate) > 0
        );
        if (!rate && pWithRate) rate = Number(pWithRate.rate);
        else if (!rate && t.parameters[0]?.rate !== undefined) {
          rate = Number(t.parameters[0].rate);
        }
        if (!unit && t.parameters[0]?.unit) unit = t.parameters[0].unit;
        if (!range && t.parameters[0]?.referenceRange) range = t.parameters[0].referenceRange;
      }
      if (!rate && t.pricing?.mrp) rate = Number(t.pricing.mrp);

      return {
        id: String(t.id || t._id || ''),
        name: t.name || t.investigation,
        category: groupName || t.category || 'General',
        unit,
        range,
        rate: Number(rate || 0),
      };
    };

    // Match the booking picker's embedded tests and panels.
    const bookingGroups = testGroups.map((group) => ({
      ...group,
      tests: [...(group.tests || []), ...(group.panels || [])],
    }));

    // 1. Resolve by bookableTestIds
    for (const testId of bookableTestIds) {
      for (const group of bookingGroups) {
        const tests = Array.isArray(group.tests) ? group.tests : [];
        const match = tests.find((t) => t && String(t.id || t._id) === testId);
        if (match && typeof match === 'object') {
          const key = (match.name || match.investigation || testId).trim().toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            resolvedTests.push({
              ...extractRateAndMeta(match, group.name),
              categoryId: group.backendId || group._id,
            });
          }
          break;
        }
      }
    }

    // 2. Resolve remaining test names
    for (const name of allNames) {
      const cleanLower = String(name || '').trim().toLowerCase();
      if (!cleanLower || seen.has(cleanLower)) continue;
      seen.add(cleanLower);

      let found = false;
      for (const group of bookingGroups) {
        if (Array.isArray(group.tests)) {
          const matchedTest = group.tests.find((t) => {
            const tName = typeof t === 'string' ? t : t?.name || t?.investigation;
            return typeof t === 'object' && String(tName || '').trim().toLowerCase() === cleanLower;
          });
          if (matchedTest && typeof matchedTest === 'object') {
            resolvedTests.push({
              ...extractRateAndMeta(matchedTest, group.name),
              id: String(matchedTest._id || matchedTest.id || name),
              name: matchedTest.name || name,
              categoryId: group.backendId || group._id,
            });
            found = true;
            break;
          }
        }
      }

      if (!found) {
        const match = [...catalogue, ...bookingTests].find(
          (t) => (t.name || t.investigation || '').trim().toLowerCase() === cleanLower
        );
        if (match) {
          resolvedTests.push({
            ...extractRateAndMeta(match, match.category || 'General'),
            id: String(match.id || match.backendId || match._id || name),
            name: match.name || name,
          });
        }
      }
    }

    const genuinePanelIds = testGroups
      .filter((g) => g.recordType === 'panel' && (selectedGroupIds.includes(g.id) || selectedGroupIds.includes(g.name)))
      .map((g) => g.name);

    return {
      tests: resolvedTests,
      bookableTestIds: resolvedTests.map((t) => t.id).filter(Boolean),
      groups: genuinePanelIds,
    };
  };

  const registerPatient = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const chosen = chosenInvestigations(form);
    const doctorId = String(form.get('doctorId') || '');
    const referringDoctor = data.doctors.find(
      (doctor) => doctor.id === doctorId || doctor.backendId === doctorId
    );

    const title = String(form.get('title') || '');
    const rawName = String(form.get('name') || '').trim();
    const firstName = String(form.get('firstName') || '').trim();
    const lastName = String(form.get('lastName') || '').trim();
    const name = rawName || [firstName, lastName].filter(Boolean).join(' ');
    const age = Number(form.get('age'));
    const ageUnit = String(form.get('ageUnit') || 'Years');
    const gender = String(form.get('gender') || '');
    const mobile = String(form.get('mobile') || '').trim();
    const email = String(form.get('email') || '').trim();
    const aadhaar = String(form.get('aadhaar') || '').trim();
    const patientHistory = String(form.get('patientHistory') || '').trim();
    const onlineReportRequested =
      form.get('onlineReportRequested') === 'on' ||
      form.get('onlineReportRequested') === 'true' ||
      Boolean(form.get('onlineReportRequested'));
    const address = String(form.get('address') || '').trim();
    const sampleType = String(form.get('sampleType') || 'Blood').trim() || 'Blood';
    const registeredOn = String(form.get('registeredOn') || date()).trim() || date();
    const collectedOn = String(form.get('collectedOn') || registeredOn).trim() || registeredOn;
    const reportedOn = String(form.get('reportedOn') || '').trim();
    const feeOverrideRaw = form.get('feeOverride');
    const feeOverride = feeOverrideRaw !== null && feeOverrideRaw !== '' ? Number(feeOverrideRaw) : null;

    let backendResult = null;
    try {
      backendResult = await api.createPatient({
        title,
        name,
        age,
        ageUnit,
        gender,
        mobile,
        email,
        aadhaar,
        patientHistory,
        onlineReportRequested,
        address,
        sampleType,
        registeredOn,
        collectedOn,
        reportedOn,
        feeOverride: feeOverride !== null ? feeOverride : undefined,
        doctorId:
          referringDoctor?.backendId ||
          (referringDoctor?.id?.length === 24 ? referringDoctor.id : (doctorId && doctorId !== 'Self' ? doctorId : undefined)),
        tests: chosen.tests.map((t) => t.name),
        bookableTestIds: chosen.bookableTestIds,
        testGroups: chosen.groups,
      });
    } catch (err) {
      setNotice({ message: err.message || 'Patient registration failed.', type: 'error' });
      return { success: false };
    }

    const patient = mapBackendPatient(backendResult.patient);
    const report = backendResult.report ? mapBackendReport(backendResult.report) : null;

    if (report) {
      transferBookingVisibilityPreferences({
        userId: currentUser?._id || currentUser?.id,
        laboratoryId: labProfile?.id || currentUser?.laboratory?._id || currentUser?.laboratory?.id,
        bookingScopeId: String(form.get('parameterVisibilityBookingScope') || ''),
        report,
      });
      clearBookingVisibilityScopeId(String(form.get('parameterVisibilityBookingScope') || ''));
    }

    setData((current) => ({
      ...current,
      patients: [patient, ...current.patients],
      reports: report ? [report, ...current.reports] : current.reports,
    }));

    formElement?.reset?.();
    setRegistrationGender('');
    setBookingPickerKey((key) => key + 1);
    setNotice({ message: 'Patient registered successfully', type: 'success' });
    invalidateMetrics();

    return { success: true, patient };
  };

  const openPatientRecord = async (patient) => {
    try {
      const fullPatient = mapBackendPatient(await api.getPatient(patient.backendId || patient.id));
      setData((current) => ({
        ...current,
        patients: [...current.patients.filter((row) => row.backendId !== fullPatient.backendId), fullPatient],
      }));
      setPatientRecordId(fullPatient.id);
      setView('patientrecord');
    } catch (error) {
      setNotice({ message: error.message || 'Failed to open patient record.', type: 'error' });
    }
  };

  const getReportForEdit = async (id) => mapBackendReport(await api.getReport(id));

  const updatePatient = async (patientId, payload) => {
    const existing = data.patients.find(
      (p) => p.id === patientId || p.backendId === patientId
    );
    const identifier = existing?.backendId || patientId;

    const backendResult = await api.updatePatient(identifier, payload);
    const updatedPatient = mapBackendPatient(backendResult);

    setData((current) => ({
      ...current,
      patients: current.patients.map((p) =>
        p.id === updatedPatient.id || (updatedPatient.backendId && p.backendId === updatedPatient.backendId)
          ? updatedPatient
          : p
      ),
      reports: current.reports.map((r) =>
        r.patientId === updatedPatient.id || r.patientBackendId === updatedPatient.backendId
          ? {
              ...r,
              patientSnapshot: r.patientSnapshot
                ? {
                    ...r.patientSnapshot,
                    name: updatedPatient.name,
                    title: updatedPatient.title,
                    age: updatedPatient.age,
                    ageUnit: updatedPatient.ageUnit,
                    gender: updatedPatient.gender,
                    mobile: updatedPatient.mobile,
                    email: updatedPatient.email,
                    address: updatedPatient.address,
                    aadhaar: updatedPatient.aadhaar,
                    patientHistory: updatedPatient.patientHistory,
                    onlineReportRequested: updatedPatient.onlineReportRequested,
                    sampleType: updatedPatient.sampleType,
                  }
                : r.patientSnapshot,
            }
          : r
      ),
    }));

    return updatedPatient;
  };

  const updateReport = async (reportId, payload) => {
    const existing = data.reports.find(
      (r) => r.id === reportId || r.backendId === reportId || r.number === reportId
    );
    const identifier = existing?.backendId || existing?.id || reportId;

    const backendResult = await api.updateReport(identifier, {
      ...payload,
      expectedVersion: payload.expectedVersion ?? existing?.version,
    });
    const updatedReport = mapBackendReport(backendResult);
    if (existing?.invoice && !updatedReport.invoice) {
      updatedReport.invoice = existing.invoice;
    }

    setData((current) => ({
      ...current,
      reports: current.reports.map((report) =>
        report.id === updatedReport.id ? updatedReport : report
      ),
    }));
    invalidateMetrics();
    return updatedReport;
  };

  const finalise = async (report, event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const customReportedOn = String(values.get('reportedOn') || date()).trim() || date();
    const tests = report.tests.map((test) => ({
      ...test,
      value: String(test.value ?? '').trim(),
      unit: String(values.get(`${test.name}-unit`) || test.unit || '').trim(),
      range: String(values.get(`${test.name}-range`) || test.range || '').trim(),
      remark: String(values.get(`${test.name}-remark`) || '').trim(),
    }));
    if (tests.some((test) => !test.optional && !test.formulaSnapshot && (test.optionIds ? !test.optionIds.length : !test.value))) {
      setNotice('Enter every observed value before finalising.');
      return;
    }

    const targetId = report.backendId || report.id;
    let finalized;
    try {
      const resultsPayload = tests.map(reportItemPayload);
      finalized = await api.finalizeReport(targetId, {
        expectedVersion: report.version,
        items: resultsPayload,
        reportedOn: customReportedOn,
      });
      reportReady.refresh.current?.();
    } catch (err) {
      setNotice({ message: err.message || 'Could not finalise the report.', type: 'error' });
      return;
    }

    const updated = {
      ...report,
      status: 'Final',
      version: finalized?.version,
      reportedOn: finalized?.reportedOn || customReportedOn,
      finalisedAt: finalized?.finalisedAt || null,
      bookedServices: finalized?.bookedServices ?? report.bookedServices,
      tests: finalized?.items ? normalizeReportItems(finalized.items, tests) : tests,
    };
    setData((current) => ({
      ...current,
      reports: current.reports.map((item) => (item.id === report.id ? updated : item)),
    }));
    setSelectedId(updated.id);
    setView('preview');
    setNotice({ message: 'Report finalised and ready to print.', type: 'success' });
    invalidateMetrics();
  };

  const openReport = (report) => {
    setSelectedId(report.id);
    setView('preview');
  };

  const openInvoice = (report) => {
    const fee = Number(report.fee || 0);
    const discount = Number(report.discount || 0);
    const paid = Number(report.paid || 0);
    const due = Math.max(0, fee - discount - paid);
    if (due > 0) {
      setNotice(
        `Collect remaining balance of ₹${due.toFixed(2)} before generating the invoice for ${report.number}.`
      );
      return;
    }
    setInvoiceId(report.id);
    setView('invoice');
  };

  const reorderReportTests = async (reportId, orderedItemIds) => {
    const targetId = String(reportId);
    const res = await api.reorderReportItems(targetId, orderedItemIds);
    if (res) {
      setData((current) => ({
        ...current,
        reports: (current.reports || []).map((r) => {
          if (String(r.id) === targetId || String(r.backendId) === targetId || String(r.number) === targetId) {
            return {
              ...r,
              version: res.version,
              bookedServices: res.bookedServices ?? r.bookedServices,
              hasCustomItemOrder: true,
              tests: res.items ? normalizeReportItems(res.items, r.tests) : r.tests,
            };
          }
          return r;
        }),
      }));
      setNotice({ message: 'Investigation order saved successfully.', type: 'success' });
    }
    return res;
  };

  const shareReportPdf = async () => {
    if (!selected) return;
    const outputMode = reportPrintOption;
    const prefix = labProfile?.code || 'Report';
    const fileName = `${prefix}-Report-${selected.number}${
      outputMode === 'without' ? '-without-letterhead' : ''
    }.pdf`;
    setReportPdfMode(outputMode);
    setIsGeneratingReportPdf(true);
    try {
      await new Promise((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))
      );
      const pdf = await createReportPdf(document.querySelector('.preview-container .report-stack'));
      const file = new File([pdf], fileName, { type: 'application/pdf' });
      api.requestReportDocument(selected.backendId || selected.id, outputMode !== 'without').catch(() => {});
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        try {
          await navigator.share({ files: [file], title: `Report ${selected.number}` });
        } catch (error) {
          if (error?.name !== 'AbortError') throw error;
        }
      } else {
        const downloadUrl = URL.createObjectURL(pdf);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = fileName;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
        setNotice({ message: 'PDF generated and downloaded. It is ready to share.', type: 'success' });
      }
    } catch {
      setNotice({ message: 'Unable to generate the PDF. Please try again.', type: 'error' });
    } finally {
      setReportPdfMode(null);
      setIsGeneratingReportPdf(false);
    }
  };

  const printCatalogue = () => {
    document.body.classList.add('print-catalogue');
    const titlePrefix = labProfile?.name ? labProfile.name.replace(/\s+/g, '-') : 'Lab';
    printDocument(`${titlePrefix}-Test-Availability`);
    window.setTimeout(() => document.body.classList.remove('print-catalogue'), 1000);
  };

  const createReport = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const patientId = form.get('patientId');
    const chosen = chosenInvestigations(form);
    if (!patientId || !chosen.tests.length) {
      setNotice({
        title: 'Validation',
        message: 'Choose a patient and at least one test group or individual investigation.',
        type: 'warning',
      });
      return;
    }
    const patient = data.patients.find(
      (item) => item.id === patientId || item.backendId === patientId
    );
    const formDoctorId = String(form.get('doctorId') || newReportDoctorId || '').trim();
    const doctorIdToUse = formDoctorId || patient?.doctorId || '';
    const referringDoctor = data.doctors.find(
      (doctor) => doctor.id === doctorIdToUse || doctor.backendId === doctorIdToUse
    );
    const inputFee = Number(form.get('fee') || 0);
    const sampleType = String(form.get('sampleType') || patient?.sampleType || 'Blood').trim() || 'Blood';
    const registeredOn = String(form.get('registeredOn') || patient?.registeredOn || date()).trim() || date();
    const collectedOn = String(form.get('collectedOn') || registeredOn).trim() || registeredOn;
    const reportedOn = String(form.get('reportedOn') || '').trim();

    let backendReport = null;
    try {
      const patientIdentifier = patient?.backendId || patient?.id || patientId;
      const backendDoctorId =
        referringDoctor?.backendId ||
        (referringDoctor?.id?.length === 24 ? referringDoctor.id : undefined);

      backendReport = await api.createReport({
        patientId: patientIdentifier,
        ...(form.has('cbcParameterIds') && { cbcParameterIds: JSON.parse(form.get('cbcParameterIds')) }),
        doctorId: backendDoctorId,
        feeOverride: inputFee > 0 ? inputFee : undefined,
        sampleType,
        registeredOn,
        collectedOn,
        reportedOn,
        tests: chosen.tests.map((t) => t.name),
        bookableTestIds: chosen.tests.map((t) => t.id).filter(Boolean),
        testGroups: chosen.groups,
      });
    } catch (err) {
      setNotice({ message: err.message || 'Booking failed.', type: 'error' });
      return;
    }

    const report = mapBackendReport(backendReport);
    transferBookingVisibilityPreferences({
      userId: currentUser?._id || currentUser?.id,
      laboratoryId: labProfile?.id || currentUser?.laboratory?._id || currentUser?.laboratory?.id,
      bookingScopeId: String(form.get('parameterVisibilityBookingScope') || ''),
      report,
    });
    clearBookingVisibilityScopeId(String(form.get('parameterVisibilityBookingScope') || ''));
    setData((current) => ({ ...current, reports: [report, ...current.reports] }));
    setSelectedId(report.id);
    setBookingPickerKey((key) => key + 1);
    setNewReportPatientId('');
    setNewReportDoctorId('');
    setBookingFee(0);
    setNotice({ message: 'Draft report created successfully', type: 'success' });
    invalidateMetrics();
    setView('results');
  };

  const addDoctor = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const raw = {
      name: String(form.get('name') || '').trim(),
      specialty: String(form.get('specialty') || '').trim(),
      mobile: String(form.get('mobile') || '').trim(),
      address: String(form.get('address') || '').trim(),
      referralPercentage: form.get('referralPercentage'),
    };
    if (!raw.name) return;

    try {
      const backendDoctor = await api.createDoctor({
        name: raw.name,
        specialty: raw.specialty,
        mobile: raw.mobile,
        address: raw.address,
        referralPercentage: Number(raw.referralPercentage || 0),
      });
      const doctor = normaliseDoctor(backendDoctor);
      setData((current) => ({ ...current, doctors: [doctor, ...current.doctors] }));
      formElement?.reset?.();
      setNotice({ message: `${doctor.name} saved to the referring doctor directory.`, type: 'success' });
      invalidateMetrics();
    } catch (err) {
      setNotice({ message: err.message || 'Failed to add doctor.', type: 'error' });
    }
  };

  const updateDoctor = async (doctorId, draft) => {
    const existing = data.doctors.find((d) => d.id === doctorId || d.backendId === doctorId);
    const updated = normaliseDoctor({ ...draft, id: existing?.id || doctorId });
    if (!updated.name) {
      setNotice({ message: 'A doctor or organisation name is required.', type: 'warning' });
      return;
    }
    try {
      const backendDoctor = await api.updateDoctor(existing?.backendId || doctorId, {
        name: updated.name,
        specialty: updated.specialty,
        mobile: updated.mobile,
        address: updated.address,
        referralPercentage: Number(updated.referralPercentage || 0),
      });
      const normalised = normaliseDoctor({ ...backendDoctor, earnings: existing?.earnings });
      setData((current) => ({
        ...current,
        doctors: current.doctors.map((doctor) =>
          doctor.id === existing?.id || doctor.id === doctorId ? normalised : doctor
        ),
      }));
      setNotice({ message: `${normalised.name} updated.`, type: 'success' });
    } catch (err) {
      setNotice({ message: err.message || 'Failed to update doctor.', type: 'error' });
    }
  };

  const collectPayment = async (report, paymentData) => {
    const isObject = typeof paymentData === 'object' && paymentData !== null;
    const prevPaid = Number(report.paid || 0);
    const numTotal =
      isObject && paymentData.total !== undefined ? Number(paymentData.total) : Number(report.fee || 0);
    const numDiscount =
      isObject && paymentData.discount !== undefined
        ? Number(paymentData.discount)
        : Number(report.discount || 0);
    const paymentMethod =
      (isObject && (paymentData.paymentMode || paymentData.paymentMethod)) ||
      report.paymentMethod ||
      'Cash';

    let collectingNow = 0;
    if (isObject) {
      if (paymentData.collectingNow !== undefined) collectingNow = Number(paymentData.collectingNow);
      else if (paymentData.amount !== undefined) collectingNow = Number(paymentData.amount);
      else if (paymentData.received !== undefined) {
        const rVal = Number(paymentData.received);
        collectingNow = rVal >= prevPaid ? rVal - prevPaid : rVal;
      }
    } else {
      collectingNow = Number(paymentData || 0);
    }
    collectingNow = Math.max(0, collectingNow);

    const reportBackendId = report.backendId || report.id;
    let recorded;
    try {
      let invoices = await api.getInvoices({ reportId: reportBackendId });
      let targetInvoice = Array.isArray(invoices) && invoices.length ? invoices[0] : null;
      if (!targetInvoice) {
        targetInvoice = await api.createInvoice({
          reportId: reportBackendId,
          total: numTotal,
          discount: numDiscount,
        });
      }

      if (collectingNow <= 0) {
        setNotice({ message: 'Enter a positive payment amount to collect.', type: 'warning' });
        return null;
      }

      recorded = await api.recordPayment(targetInvoice._id || targetInvoice.id, {
        amount: collectingNow,
        method: paymentMethod,
        ...(prevPaid === 0 ? { discount: numDiscount, total: numTotal } : {}),
      });
    } catch (err) {
      setNotice({ message: err.message || 'Failed to record payment.', type: 'error' });
      throw err;
    }

    const updatedInvoice = recorded?.invoice || {};
    const newTotalFee = Number(updatedInvoice.total ?? numTotal);
    const newDiscount = Number(updatedInvoice.discount ?? numDiscount);
    const newTotalPaid = Number(updatedInvoice.paid ?? (prevPaid + collectingNow));
    const newDue = Number(updatedInvoice.balance ?? Math.max(0, newTotalFee - newDiscount - newTotalPaid));

    setData((current) => ({
      ...current,
      reports: current.reports.map((item) =>
        item.id === report.id || item.backendId === reportBackendId
          ? {
              ...item,
              fee: newTotalFee,
              discount: newDiscount,
              paid: newTotalPaid,
              paymentMethod,
              paidOn: date(),
              isCollected: newDue === 0,
              invoice: {
                ...(item.invoice || {}),
                ...updatedInvoice,
              },
            }
          : item
      ),
    }));

    const p = resolvePatientForReport(report);
    const pName = p ? patientName(p) : 'Patient';
    if (newDue === 0) {
      setNotice({
        title: 'Payment complete',
        message:
          prevPaid > 0
            ? `Due cleared: ₹${collectingNow.toFixed(2)} collected for ${pName} (${report.number}). Full bill of ₹${newTotalFee.toFixed(2)} is now Paid in Full.`
            : `Full payment of ₹${collectingNow.toFixed(2)} recorded for ${pName} (${report.number}). Tax Invoice is ready to print.`,
        type: 'success',
      });
    } else {
      setNotice({
        title: 'Partial payment recorded',
        message: `Partial payment of ₹${collectingNow.toFixed(2)} recorded for ${pName} (${report.number}). Remaining due: ₹${newDue.toFixed(2)}.`,
        type: 'warning',
      });
    }
    invalidateMetrics();
    return recorded;
  };

  useEffect(() => {
    if (!reportPrintMode || !selected) return;
    let cancelled = false;
    const print = async () => {
      try {
        await waitForReportPages(document.querySelector('.preview-container .report-stack'));
        const prefix = labProfile?.code || 'Report';
        if (!cancelled) {
          printDocument(`${prefix}-Report-${selected.number}${reportPrintMode === 'without' ? '-without-letterhead' : ''}`);
          api.requestReportDocument(selected.backendId || selected.id, reportPrintMode !== 'without').catch(() => {});
        }
      } catch (error) {
        if (!cancelled) setNotice({ message: error.message, type: 'error' });
      } finally {
        if (!cancelled) setReportPrintMode(null);
      }
    };
    print();
    return () => {
      cancelled = true;
    };
  }, [reportPrintMode, selected, labProfile]);

  const handleLogin = async (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const username = String(values.get('username') || '').trim();
    const password = String(values.get('password') || '').trim();
    setLoginError('');

    if (!username || !password) {
      setLoginError('Please enter username/email and password.');
      return;
    }

    try {
      setAuthLoading(true);
      const loginRes = await api.login(username, password);
      const user = loginRes?.user;
      if (user) {
        setCurrentUser(user);
        if (user.laboratory) {
          setLabProfile(mapLabProfile(user.laboratory));
        }
      }
      setLoggedIn(true);
      setLoginError('');
      setNotice({
        message: `Connected to ${user?.laboratory?.name || labProfile?.name || 'Laboratory'}.`,
        type: 'success',
      });
    } catch (err) {
      setLoggedIn(false);
      setCurrentUser(null);
      setLoginError(err.message || 'The username or password is incorrect.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSendOtp = async (event) => {
    event.preventDefault();
    const identifier = forgotIdentifier.trim();
    if (!identifier) return;

    try {
      setAuthLoading(true);
      setAuthNotice('');
      const isEmail = identifier.includes('@');
      const payload = isEmail ? { email: identifier } : { username: identifier };
      const res = await api.forgetPassword(payload);

      const emailReturned = res?.email || identifier;
      setMaskedEmail(emailReturned);
      setAuthMode('reset');

      let msg = `OTP sent to ${emailReturned}. Valid for 10 minutes.`;
      if (res?.devOtp) {
        msg += ` [Dev OTP: ${res.devOtp}]`;
      }
      setAuthNotice(msg);
      setAuthNoticeType('success');
    } catch (err) {
      setAuthNotice(err.message || 'Failed to send OTP. Please check the email/username and try again.');
      setAuthNoticeType('error');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendOtp = async () => {
    const identifier = forgotIdentifier.trim();
    if (!identifier) return;

    try {
      setAuthLoading(true);
      setAuthNotice('');
      const isEmail = identifier.includes('@');
      const payload = isEmail ? { email: identifier } : { username: identifier };
      const res = await api.forgetPassword(payload);

      let msg = `A new OTP has been sent to ${res?.email || identifier}.`;
      if (res?.devOtp) {
        msg += ` [Dev OTP: ${res.devOtp}]`;
      }
      setAuthNotice(msg);
      setAuthNoticeType('success');
    } catch (err) {
      setAuthNotice(err.message || 'Failed to resend OTP.');
      setAuthNoticeType('error');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    if (newPassword.length < 6) {
      setAuthNotice('Password must be at least 6 characters long.');
      setAuthNoticeType('error');
      return;
    }
    if (newPassword !== confirmPassword) {
      setAuthNotice('Passwords do not match. Please re-enter.');
      setAuthNoticeType('error');
      return;
    }
    if (!resetOtp.trim()) {
      setAuthNotice('Please enter the 6-digit OTP code.');
      setAuthNoticeType('error');
      return;
    }

    try {
      setAuthLoading(true);
      setAuthNotice('');
      const identifier = forgotIdentifier.trim();
      const isEmail = identifier.includes('@');
      const payload = {
        ...(isEmail ? { email: identifier } : { username: identifier }),
        otp: resetOtp.trim(),
        newPassword,
      };

      await api.resetPassword(payload);

      setAuthMode('login');
      setResetOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice({
        title: 'Password reset successful',
        message: 'Your password has been reset successfully! You can now log in with your new password.',
        type: 'success',
      });
    } catch (err) {
      setAuthNotice(err.message || 'Failed to reset password. Please verify the OTP.');
      setAuthNoticeType('error');
    } finally {
      setAuthLoading(false);
    }
  };

  useEffect(() => subscribeToSession((event) => {
    if (event === 'logout') {
      setLoggedIn(false);
      setCurrentUser(null);
      setSessionExpired(false);
      setScreenErrors({});
      screenRequests.current = new Map();
      setBookingTests([]);
      setTestBookingLoading(false);
      setData(EMPTY_DATA);
      setDashboardStats({ metrics: null, recentReports: [] });
      setBillingSummary(null);
      setTestGroups([]);
      setSelectedId(null);
      setInvoiceId(null);
      setPatientRecordId(null);
      setNewReportPatientId('');
      setNewReportDoctorId('');
      setBookingFee(0);
      setRegistrationGender('');
      setReportPrintMode(null);
      setReportPdfMode(null);
      setPatientSearch('');
      setNotice('');
      setLoginError('');
      setView('dashboard');
    } else if (loggedIn) {
      setLoginError('');
      setSessionExpired(true);
    }
  }), [loggedIn]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch (error) {
      setLoginError(error.message);
      setNotice({ message: error.message, type: 'error' });
    }
  };

  const resumeSession = async (event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setAuthLoading(true);
    setLoginError('');
    try {
      const result = await api.login(String(fields.get('username')).trim(), String(fields.get('password')), true);
      setCurrentUser(result.user);
      setSessionExpired(false);
      screenRequests.current = new Map();
    } catch (error) {
      setLoginError(error.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const value = {
    bootstrapError,
    retryBootstrap: () => {
      setBootstrapError('');
      setAuthChecked(false);
      setBootstrapAttempt((attempt) => attempt + 1);
    },
    sessionExpired,
    resumeSession,
    screenError: (SCREEN_RESOURCES[view] || []).map((key) => screenErrors[key]).find(Boolean),
    retryScreen: loadScreen,
    canViewReportNotifications,
    reportReadyNotifications: reportReady.notifications,
    reportNotificationsUnavailable: reportReady.unavailable,
    reportReady,
    data,
    setData,
    view,
    setView,
    selectedId,
    setSelectedId,
    invoiceId,
    setInvoiceId,
    patientRecordId,
    setPatientRecordId,
    newReportPatientId,
    setNewReportPatientId,
    newReportDoctorId,
    setNewReportDoctorId,
    bookingFee,
    setBookingFee,
    testBookingLoading,
    bookingTests,
    bookingPickerKey,
    setBookingPickerKey,
    registrationGender,
    setRegistrationGender,
    reportPrintMode,
    setReportPrintMode,
    reportPrintOption,
    setReportPrintOption,
    reportPdfMode,
    setReportPdfMode,
    isGeneratingReportPdf,
    setIsGeneratingReportPdf,
    patientSearch,
    setPatientSearch,
    registrationRef,
    notice,
    setNotice,
    showPassword,
    setShowPassword,
    authMode,
    setAuthMode,
    forgotIdentifier,
    setForgotIdentifier,
    maskedEmail,
    setMaskedEmail,
    resetOtp,
    setResetOtp,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    showNewPassword,
    setShowNewPassword,
    authLoading,
    setAuthLoading,
    authNotice,
    setAuthNotice,
    authNoticeType,
    setAuthNoticeType,
    loginError,
    setLoginError,
    authChecked,
    loggedIn,
    setLoggedIn,
    currentUser,
    setCurrentUser,
    labProfile,
    setLabProfile,
    metadata,
    dashboardStats,
    billingSummary,
    testGroups,
    setTestGroups,
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebar,

    // Computed
    selected,
    selectedPatient,
    invoiceReport,
    invoicePatient,
    recordPatient,
    finalReports,
    totalPatients,
    todayPatients,
    todayBookings,
    pendingReports,
    todayRevenue,
    todayRelease,
    latestReport,
    latestPatient,
    catalogue,

    // Methods
    save,
    syncWithBackend,
    chosenInvestigations,
    registerPatient,
    openPatientRecord,
    getReportForEdit,
    updatePatient,
    updateReport,
    finalise,
    openReport,
    openInvoice,
    shareReportPdf,
    printCatalogue,
    createReport,
    addDoctor,
    updateDoctor,
    collectPayment,
    handleLogin,
    handleLogout,
    handleSendOtp,
    handleResendOtp,
    handleResetPassword,
    reorderReportTests,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
