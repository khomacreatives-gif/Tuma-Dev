const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeRunnerApplication } = require('./runner-application');

const validApplication = {
  fullName: 'Tadala Phiri',
  phone: '+265 888 123 456',
  email: 'tadala@example.com',
  city: 'Lilongwe',
  homeArea: 'Area 10',
  preferredLanguage: 'Both',
  selectedTaskTypes: ['Shopping & Groceries', 'Pharmacy'],
  transportMethod: 'Motorbike',
  availability: 'Flexible',
  experienceMotivation: 'Local delivery experience.',
  confirmedAccurate: true,
  understandsNoGuarantee: true,
  identityVerificationConsent: true,
  nationalIdNumber: 'must-not-be-persisted',
  dateOfBirth: '1990-01-01',
  emergencyContactPhone: '+265 999 123 456',
};

test('runner application accepts only bounded operational fields', () => {
  const application = sanitizeRunnerApplication(validApplication);

  assert.deepEqual(application, {
    fullName: 'Tadala Phiri',
    phone: '+265 888 123 456',
    email: 'tadala@example.com',
    cityHub: 'Lilongwe',
    homeArea: 'Area 10',
    preferredLanguage: 'Both',
    selectedTaskTypes: ['Shopping & Groceries', 'Pharmacy'],
    transportMethod: 'Motorbike',
    availability: 'Flexible',
    experienceMotivation: 'Local delivery experience.',
    confirmedAccurate: true,
    understandsNoGuarantee: true,
    identityVerificationConsent: true,
  });
  assert.equal('nationalIdNumber' in application, false);
  assert.equal('dateOfBirth' in application, false);
  assert.equal('emergencyContactPhone' in application, false);
});

test('runner application requires verification consent and allowed task types', () => {
  assert.throws(() => sanitizeRunnerApplication({
    ...validApplication,
    identityVerificationConsent: false,
  }), /confirmations are required/);

  assert.throws(() => sanitizeRunnerApplication({
    ...validApplication,
    selectedTaskTypes: ['Unexpected task'],
  }), /valid task type/);
});
