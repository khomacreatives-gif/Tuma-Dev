const test = require('node:test');
const assert = require('node:assert/strict');
const {
  APPROVED_PILOT_CITIES,
  PILOT_CITY_AREAS,
  APPROVED_CATEGORY_IDS,
  FAIL_CLOSED_PILOT_CONFIGURATION,
  BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
  DEFAULT_PILOT_CONFIGURATION,
  resolveCanonicalAreaForCity,
  parseStrictPilotConfiguration,
  normalizePilotConfiguration,
  validatePilotConfigurationUpdate,
  isValidMalawiPhone,
  evaluatePilotAvailability,
} = require('./pilot-availability');

test('default configuration fails closed while explicit bootstrap template opens all 4 cities and 7 categories', () => {
  assert.equal(DEFAULT_PILOT_CONFIGURATION.status, 'paused');
  assert.equal(FAIL_CLOSED_PILOT_CONFIGURATION.status, 'paused');
  assert.equal(FAIL_CLOSED_PILOT_CONFIGURATION.capacity, 'paused');
  assert.deepEqual(FAIL_CLOSED_PILOT_CONFIGURATION.activeCities, []);
  assert.deepEqual(FAIL_CLOSED_PILOT_CONFIGURATION.availableCategoryIds, []);
  assert.deepEqual(FAIL_CLOSED_PILOT_CONFIGURATION.serviceHours, ['closed']);

  assert.equal(BOOTSTRAP_OPEN_PILOT_CONFIGURATION.status, 'open');
  assert.deepEqual([...APPROVED_PILOT_CITIES], ['Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu']);
  assert.equal(PILOT_CITY_AREAS.Lilongwe.length, 10);
  assert.ok(!PILOT_CITY_AREAS.Lilongwe.includes('Area 15'));
  assert.ok(!PILOT_CITY_AREAS.Lilongwe.includes('Area 17'));
  assert.equal(PILOT_CITY_AREAS.Blantyre.length, 7);
  assert.equal(PILOT_CITY_AREAS.Zomba.length, 4);
  assert.equal(PILOT_CITY_AREAS.Mzuzu.length, 3);
  assert.equal(APPROVED_CATEGORY_IDS.length, 7);
});

test('boundary-safe area resolver rejects unapproved areas, substring spoofing, and cross-city mismatches', () => {
  assert.equal(resolveCanonicalAreaForCity('Lilongwe', 'Area 47 Sector 3'), 'Area 47');
  assert.equal(resolveCanonicalAreaForCity('Lilongwe', 'City Centre'), 'Lilongwe Town / City Centre');
  assert.equal(resolveCanonicalAreaForCity('Blantyre', 'CBD'), 'Central Business District (CBD)');

  // Substring spoofing & removed Lilongwe areas must fail
  assert.equal(resolveCanonicalAreaForCity('Lilongwe', 'Area 1'), null);
  assert.equal(resolveCanonicalAreaForCity('Lilongwe', 'Area 4'), null);
  assert.equal(resolveCanonicalAreaForCity('Lilongwe', 'Area 15'), null);
  assert.equal(resolveCanonicalAreaForCity('Lilongwe', 'Area 17'), null);
  assert.equal(resolveCanonicalAreaForCity('Lilongwe', 'Area 1 0'), null);

  // Cross-city area names must never resolve
  assert.equal(resolveCanonicalAreaForCity('Lilongwe', 'UNIMA / Chancellor College'), null);
  assert.equal(resolveCanonicalAreaForCity('Zomba', 'Area 47'), null);
  assert.equal(resolveCanonicalAreaForCity('Other', 'Area 47'), null);
});

test('parseStrictPilotConfiguration and normalizePilotConfiguration reject malformed configs and preserve disabled subsets', () => {
  const missing = parseStrictPilotConfiguration(null);
  assert.equal(missing.valid, false);
  assert.equal(missing.errorCode, 'PILOT_CONFIG_MISSING');
  assert.equal(missing.config.status, 'paused');

  const malformedCity = parseStrictPilotConfiguration({
    ...BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
    activeCities: ['Salima'],
  });
  assert.equal(malformedCity.valid, false);
  assert.equal(malformedCity.errorCode, 'PILOT_CONFIG_MALFORMED');
  assert.equal(malformedCity.config.status, 'paused');

  const mixedHours = parseStrictPilotConfiguration({
    ...BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
    serviceHours: ['morning', 'closed'],
  });
  assert.equal(mixedHours.valid, false);
  assert.equal(mixedHours.errorCode, 'PILOT_CONFIG_MALFORMED');

  const normalized = normalizePilotConfiguration({
    status: 'open',
    cityHub: 'Blantyre',
    activeCities: ['Blantyre'],
    activeAreasByCity: {
      Lilongwe: [],
      Blantyre: ['Central Business District (CBD)'],
      Zomba: [],
      Mzuzu: [],
    },
    availableCategoryIds: ['pickup_delivery'],
    serviceHours: ['morning'],
    capacity: 'limited',
  });

  assert.equal(normalized.status, 'open');
  assert.deepEqual(normalized.activeCities, ['Blantyre']);
  assert.deepEqual(normalized.activeAreasByCity.Lilongwe, []);
  assert.deepEqual(normalized.activeAreasByCity.Blantyre, ['Central Business District (CBD)']);
  assert.deepEqual(normalized.availableCategoryIds, ['pickup_delivery']);
});

test('validatePilotConfigurationUpdate rejects unapproved cities, areas, and conflicting service hours', () => {
  const badCity = validatePilotConfigurationUpdate({
    ...BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
    activeCities: ['Lilongwe', 'Other'],
  });
  assert.equal(badCity.valid, false);

  const badArea = validatePilotConfigurationUpdate({
    ...BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
    activeAreasByCity: {
      ...BOOTSTRAP_OPEN_PILOT_CONFIGURATION.activeAreasByCity,
      Lilongwe: ['Area 15', 'Area 47'],
    },
  });
  assert.equal(badArea.valid, false);

  const mixedHours = validatePilotConfigurationUpdate({
    ...BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
    serviceHours: ['morning', 'closed'],
  });
  assert.equal(mixedHours.valid, false);
});

test('Malawi phone validator accepts valid +265 and local 0 numbers and rejects invalid formats', () => {
  assert.equal(isValidMalawiPhone('+265 999 123 456'), true);
  assert.equal(isValidMalawiPhone('0888123456'), true);
  assert.equal(isValidMalawiPhone('+265 1 755 123'), true);

  assert.equal(isValidMalawiPhone('12345'), false);
  assert.equal(isValidMalawiPhone('+44 7700 900077'), false);
  assert.equal(isValidMalawiPhone('+265 712 345 678'), false);
});

test('evaluatePilotAvailability fails closed on missing/malformed config and validates all 7 categories & schedules when open', () => {
  const missingEval = evaluatePilotAvailability(null, {
    city: 'Lilongwe',
    pickupArea: 'Area 47',
    dropoffArea: 'Old Town',
    category: 'grocery_market',
  });
  assert.equal(missingEval.allowed, false);
  assert.equal(missingEval.errorCode, 'PILOT_CONFIG_MISSING');

  const refDate = new Date(2026, 10, 21, 10, 0, 0);
  for (const catId of APPROVED_CATEGORY_IDS) {
    const res = evaluatePilotAvailability(BOOTSTRAP_OPEN_PILOT_CONFIGURATION, {
      city: 'Zomba',
      pickupArea: 'UNIMA / Chancellor College',
      dropoffArea: 'Zomba City Centre',
      category: catId,
      preferredTime: '14:00',
      // 2026-11-23 is a Monday; 2026-11-22 is a Sunday (closed day).
      preferredDate: '2026-11-23',
      isScheduled: true,
      referenceDate: refDate,
    });
    assert.equal(res.allowed, true, `Expected category ${catId} to pass`);
  }

  const pastDateRes = evaluatePilotAvailability(BOOTSTRAP_OPEN_PILOT_CONFIGURATION, {
    city: 'Lilongwe',
    pickupArea: 'Area 47',
    dropoffArea: 'Old Town',
    category: 'grocery_market',
    preferredTime: '10:00',
    preferredDate: '2026-11-20',
    isScheduled: true,
    referenceDate: refDate,
  });
  assert.equal(pastDateRes.allowed, false);
  assert.equal(pastDateRes.errorCode, 'PAST_SCHEDULE_DATE');

  const nightRes = evaluatePilotAvailability(BOOTSTRAP_OPEN_PILOT_CONFIGURATION, {
    city: 'Lilongwe',
    pickupArea: 'Area 47',
    dropoffArea: 'Old Town',
    category: 'grocery_market',
    preferredTime: '21:30',
    preferredDate: '2026-11-23',
    isScheduled: true,
    referenceDate: refDate,
  });
  assert.equal(nightRes.allowed, false);
  assert.equal(nightRes.errorCode, 'OUTSIDE_SERVICE_HOURS');
});
