import { request, login, logout, restoreSession } from './apiClient';

function buildQuery(params = {}) {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  if (!entries.length) return '';
  return '?' + new URLSearchParams(entries).toString();
}

export const api = {
  // Public laboratory & metadata bootstrap
  getLaboratory() {
    return request('/laboratory');
  },
  updateLaboratory(payload) {
    return request('/laboratory', 'PATCH', payload);
  },
  getMetadata() {
    return request('/metadata');
  },

  // Auth
  login(identifier, password, resume) {
    const isEmail = identifier && identifier.includes('@');
    const body = isEmail ? { email: identifier, password } : { username: identifier, password };
    return login(body, resume);
  },
  getMe() {
    return request('/me');
  },
  updateProfile(payload) {
    return request('/auth/profile', 'PUT', payload);
  },
  logout() {
    return logout();
  },
  restoreSession,
  logoutAll() {
    return logout(true);
  },
  forgetPassword(payload) {
    return request('/auth/forget-password', 'POST', payload);
  },
  resetPassword(payload) {
    return request('/auth/password-reset', 'POST', payload);
  },

  // Dashboard
  getDashboardStats() {
    return request('/dashboard/stats');
  },
  getReportReadyNotifications(signal) {
    return request('/dashboard/report-notifications', 'GET', undefined, signal);
  },

  // Patients
  async getPatients(params = {}) {
    const data = await request('/patients' + buildQuery(params));
    return Array.isArray(data) ? data : (data?.patients || []);
  },
  getPatientsPage(params = {}) {
    return request('/patients' + buildQuery(params));
  },
  createPatient(payload) {
    return request('/patients', 'POST', payload);
  },
  getPatient(id) {
    return request(`/patients/${encodeURIComponent(id)}`);
  },
  updatePatient(id, payload) {
    return request(`/patients/${encodeURIComponent(id)}`, 'PATCH', payload);
  },

  // Doctors
  async getDoctors(params = {}) {
    const data = await request('/doctors' + buildQuery(params));
    return Array.isArray(data) ? data : (data?.doctors || []);
  },
  createDoctor(payload) {
    return request('/doctors', 'POST', payload);
  },
  updateDoctor(id, payload) {
    return request(`/doctors/${encodeURIComponent(id)}`, 'PATCH', payload);
  },
  getDoctorEarnings(id, params = {}) {
    return request(`/doctors/${encodeURIComponent(id)}/earnings` + buildQuery(params));
  },

  // Standalone Tests
  async getTests(params = {}) {
    const data = await request('/tests' + buildQuery(params));
    return Array.isArray(data) ? data : (data?.tests || []);
  },
  createTest(payload) {
    return request('/tests', 'POST', payload);
  },
  updateTest(id, payload) {
    return request(`/tests/${encodeURIComponent(id)}`, 'PATCH', payload);
  },
  deleteTest(id) {
    return request(`/tests/${encodeURIComponent(id)}`, 'DELETE');
  },

  // Test Groups
  getTestGroups() {
    return request('/test-groups');
  },
  createTestGroup(payload) {
    return request('/test-groups', 'POST', payload);
  },

  // Reports & Results
  async getReports(params = {}) {
    const data = await request('/reports' + buildQuery(params));
    return Array.isArray(data) ? data : (data?.reports || []);
  },
  getReportsPage(params = {}) {
    return request('/reports' + buildQuery(params));
  },
  getReport(id) {
    return request(`/reports/${encodeURIComponent(id)}`);
  },
  createReport(payload) {
    return request('/reports', 'POST', payload);
  },
  updateReport(id, payload) {
    return request(`/reports/${encodeURIComponent(id)}`, 'PATCH', payload);
  },
  saveResults(reportId, items, expectedVersion) {
    return request(`/reports/${encodeURIComponent(reportId)}/results`, 'PATCH', { items, expectedVersion });
  },
  finalizeReport(reportId, payload = {}) {
    return request(`/reports/${encodeURIComponent(reportId)}/finalize`, 'POST', payload);
  },
  reopenReport(reportId, reason) {
    return request(`/reports/${encodeURIComponent(reportId)}/reopen`, 'POST', { reason });
  },
  reorderReportItems(reportId, orderedItemIds) {
    return request(`/reports/${encodeURIComponent(reportId)}/reorder`, 'PUT', { orderedItemIds });
  },
  requestReportDocument(reportId, withLetterhead = true) {
    return request(`/reports/${encodeURIComponent(reportId)}/documents`, 'POST', { withLetterhead });
  },
  downloadDocument(docId) {
    return request(`/documents/${encodeURIComponent(docId)}/download`);
  },

  // Clinical Formulas & Parameter Configuration
  resultOptionTemplates() {
    return request('/result-option-templates');
  },
  formulas(path = '', method, body) {
    return request('/formulas' + path, method, body);
  },
  dependencyCandidates(testId, parameterId, formulaId, version, variable, search, signal) {
    const query = new URLSearchParams({
      formulaId,
      version: String(version),
      variable,
      search: search || '',
    }).toString();
    return request(
      `/test-catalogue/tests/${encodeURIComponent(testId)}/parameters/${encodeURIComponent(parameterId)}/dependency-candidates?${query}`,
      'GET',
      undefined,
      signal
    );
  },
  saveCalculationInputs(reportId, data) {
    return request(`/reports/${encodeURIComponent(reportId)}/results/calculation-inputs`, 'PATCH', data);
  },
  parameterConfig(testId, paramId, action = 'result-config', method, body) {
    return request(
      `/test-catalogue/tests/${encodeURIComponent(testId)}/parameters/${encodeURIComponent(paramId)}/${action}`,
      method,
      body
    );
  },
  reportFormulaPreviews(id, signal) {
    return request(`/reports/${encodeURIComponent(id)}/results/formula-previews`, 'GET', undefined, signal);
  },
  applyApprovedFormulas(id, expectedVersion) {
    return request(`/reports/${encodeURIComponent(id)}/results/apply-approved-formulas`, 'POST', { expectedVersion });
  },
  previewReportResults(id, items, signal) {
    return request(`/reports/${encodeURIComponent(id)}/results/preview`, 'POST', { items }, signal);
  },

  // Invoices & Billing
  async getInvoices(params = {}) {
    const data = await request('/invoices' + buildQuery(params));
    return Array.isArray(data) ? data : (data?.invoices || []);
  },
  getInvoicesPage(params = {}) {
    return request('/invoices' + buildQuery(params));
  },
  createInvoice(payload) {
    return request('/invoices', 'POST', payload);
  },
  recordPayment(invoiceId, payload) {
    return request(`/invoices/${encodeURIComponent(invoiceId)}/payments`, 'POST', payload);
  },
  getBillingSummary(params = {}) {
    return request('/billing/summary' + buildQuery(params));
  },

  // Category-wise 3-level Test Catalogue Management
  getCatalogueCategories() {
    return request('/test-catalogue/categories');
  },
  async getCatalogueTests(category = 'All', params = {}) {
    const query = new URLSearchParams({
      limit: String(params.limit ?? 0),
      ...(params.page ? { page: String(params.page) } : {}),
      ...(params.search ? { search: params.search } : {}),
      ...(params.testType ? { testType: params.testType } : {}),
      ...(params.status ? { status: params.status } : {}),
    }).toString();
    const path = `/test-catalogue/categories/${encodeURIComponent(category)}/tests?${query}`;
    const { data, meta } = await request(path, 'GET', undefined, undefined, { includeMeta: true });
    if (Array.isArray(data) && meta?.pagination) {
      return { tests: data, pagination: meta.pagination };
    }
    return data;
  },
  getCatalogueTest(testId) {
    return request(`/test-catalogue/tests/${encodeURIComponent(testId)}`);
  },
  createCatalogueTest(category, payload) {
    return request(`/test-catalogue/categories/${encodeURIComponent(category)}/tests`, 'POST', payload);
  },
  updateCatalogueTest(testId, payload) {
    return request(`/test-catalogue/tests/${encodeURIComponent(testId)}`, 'PUT', payload);
  },
  deleteCatalogueTest(testId) {
    return request(`/test-catalogue/tests/${encodeURIComponent(testId)}`, 'DELETE');
  },
  reorderCatalogueCategories(orderedCategoryNames) {
    return request('/test-catalogue/categories/reorder', 'PUT', { orderedCategoryNames });
  },
  reorderCategoryTests(category, orderedTestIds) {
    return request(`/test-catalogue/categories/${encodeURIComponent(category)}/reorder`, 'PUT', { orderedTestIds });
  },
  reorderTestParameters(testId, orderedParamIds) {
    return request(`/test-catalogue/tests/${encodeURIComponent(testId)}/parameters/reorder`, 'PUT', { orderedParamIds });
  },
  addCatalogueParameter(testId, payload) {
    return request(`/test-catalogue/tests/${encodeURIComponent(testId)}/parameters`, 'POST', payload);
  },
  updateCatalogueParameter(testId, paramId, payload) {
    return request(`/test-catalogue/tests/${encodeURIComponent(testId)}/parameters/${encodeURIComponent(paramId)}`, 'PUT', payload);
  },
  removeCatalogueParameter(testId, paramId) {
    return request(`/test-catalogue/tests/${encodeURIComponent(testId)}/parameters/${encodeURIComponent(paramId)}`, 'DELETE');
  },
};
