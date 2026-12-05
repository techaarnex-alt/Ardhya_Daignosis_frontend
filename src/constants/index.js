// Pure frontend UI helpers only — all laboratory, user, catalogue, and domain data comes from backend APIs.

export const PATIENT_TITLES = [
  'Mr.', 'Mrs.', 'Smt.', 'Kumari', 'Shri.', 'Miss.', 'Master', 'Mohd.',
  'Baby', 'Baby of', 'Wife of', 'Mother of', 'Son of', 'Daughter of',
  'Ms.', 'Miss./Mrs.', 'Selvi', 'Sk.', 'PROF', 'Dr.', 'Child', 'Md.', 'Mx.',
];

export const EMPTY_LAB_PROFILE = {
  id: '',
  code: '',
  name: '',
  tagline: '',
  address: '',
  phones: [],
  email: '',
  certificateNumber: '',
  medicalCertificate: '',
  registrationDetails: '',
  registrationAuthority: '',
  authorisedSignatory: '',
  services: [],
  signatory: {
    name: '',
    degrees: '',
    designation: '',
  },
  technicians: [],
  letterheadAssetUrl: '',
  watermarkAssetUrl: '',
};
