const CITIES = new Set(['Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu', 'Other']);
const LANGUAGES = new Set(['English', 'Chichewa', 'Both']);
const TRANSPORT_METHODS = new Set(['Walking', 'Bicycle', 'Motorbike', 'Car', 'Public transport']);
const AVAILABILITY_OPTIONS = new Set(['Weekdays', 'Evenings', 'Weekends', 'Flexible']);
const TASK_TYPES = new Set([
  'Shopping & Groceries',
  'Pickups & Deliveries',
  'Pharmacy',
  'Documents & Office',
  'Queue Standing',
  'Personal Errands',
]);

function cleanText(value, maxLength) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength)
    : '';
}

function requireText(value, field, maxLength) {
  const result = cleanText(value, maxLength);
  if (!result) throw new Error(`${field} is required.`);
  return result;
}

function requireChoice(value, choices, field) {
  if (typeof value !== 'string' || !choices.has(value)) {
    throw new Error(`${field} is invalid.`);
  }
  return value;
}

function sanitizeRunnerApplication(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Runner application details are required.');
  }

  const fullName = requireText(input.fullName, 'Full name', 100);
  const phone = requireText(input.phone, 'Phone number', 30);
  if (phone.length < 7) throw new Error('A valid phone number is required.');

  const email = cleanText(input.email, 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('A valid email address is required.');
  }

  if (!Array.isArray(input.selectedTaskTypes) || input.selectedTaskTypes.length === 0 ||
      input.selectedTaskTypes.length > TASK_TYPES.size ||
      input.selectedTaskTypes.some((type) => typeof type !== 'string' || !TASK_TYPES.has(type)) ||
      new Set(input.selectedTaskTypes).size !== input.selectedTaskTypes.length) {
    throw new Error('Choose at least one valid task type.');
  }
  if (input.confirmedAccurate !== true || input.understandsNoGuarantee !== true ||
      input.identityVerificationConsent !== true) {
    throw new Error('All application and identity-verification confirmations are required.');
  }

  return {
    fullName,
    phone,
    ...(email ? { email } : {}),
    cityHub: requireChoice(input.city, CITIES, 'City'),
    homeArea: requireText(input.homeArea, 'Area or neighbourhood', 100),
    preferredLanguage: requireChoice(input.preferredLanguage, LANGUAGES, 'Language'),
    selectedTaskTypes: [...input.selectedTaskTypes],
    transportMethod: requireChoice(input.transportMethod, TRANSPORT_METHODS, 'Transport method'),
    availability: requireChoice(input.availability, AVAILABILITY_OPTIONS, 'Availability'),
    experienceMotivation: cleanText(input.experienceMotivation, 1000),
    confirmedAccurate: true,
    understandsNoGuarantee: true,
    identityVerificationConsent: true,
  };
}

module.exports = { sanitizeRunnerApplication };
