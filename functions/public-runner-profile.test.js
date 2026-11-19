const test = require('node:test');
const assert = require('node:assert/strict');
const { toPublicRunnerProfile } = require('./public-runner-profile');

test('public runner projection exposes only approved fields', () => {
  const profile = toPublicRunnerProfile('runner-uid-private', {
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    fullName: 'Tadala Phiri',
    email: 'private@example.com',
    phoneNumber: '+265 888 123 456',
    homeArea: 'Private home area',
    nationalIdNumber: 'private-id',
    publicBio: 'Careful local courier.',
    transportMethod: 'Motorbike',
    cityHub: 'Lilongwe',
    rating: 4.8,
    completedTasksCount: 12,
  });

  assert.deepEqual(Object.keys(profile).sort(), [
    'avatarUrl',
    'bio',
    'cityHub',
    'completedTasksCount',
    'displayName',
    'id',
    'isPromoted',
    'isVerified',
    'promotionPlan',
    'rating',
    'transportMethod',
  ]);
  assert.equal(profile.displayName, 'Tadala P.');
  assert.equal(profile.isVerified, true);
  assert.equal(profile.isPromoted, false);
  assert.equal(profile.promotionPlan, null);
  assert.equal(profile.rating, 4.8);
  assert.equal(profile.completedTasksCount, 12);
  assert.equal(JSON.stringify(profile).includes('private@example.com'), false);
  assert.equal(JSON.stringify(profile).includes('private-id'), false);
});

test('public runner projection exposes active promotions and hides expired promotions', () => {
  const activePromo = toPublicRunnerProfile('runner-promo-1', {
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    fullName: 'Tadala Phiri',
    isPromoted: true,
    promotionPlan: 'weekly',
    promotedUntil: new Date(Date.now() + 86400000).toISOString(),
  });
  assert.equal(activePromo.isPromoted, true);
  assert.equal(activePromo.promotionPlan, 'weekly');

  const expiredPromo = toPublicRunnerProfile('runner-promo-2', {
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    fullName: 'Tadala Phiri',
    isPromoted: true,
    promotionPlan: 'daily',
    promotedUntil: new Date(Date.now() - 86400000).toISOString(),
  });
  assert.equal(expiredPromo.isPromoted, false);
  assert.equal(expiredPromo.promotionPlan, null);
});

test('public runner projection rejects unsafe avatars and invalid statistics', () => {
  const profile = toPublicRunnerProfile('runner-uid-private', {
    role: 'runner',
    accountStatus: 'pending',
    fullName: 'Kondwani',
    avatarUrl: 'http://example.com/avatar.png',
    rating: 9,
    completedTasksCount: -1,
  });

  assert.equal(profile.avatarUrl, null);
  assert.equal(profile.isVerified, false);
  assert.equal(profile.rating, null);
  assert.equal(profile.completedTasksCount, null);
});

test('active status alone does not mark a runner verified', () => {
  const identityOnly = toPublicRunnerProfile('runner-uid-private', {
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'pending',
    fullName: 'Kondwani',
  });
  const operationsOnly = toPublicRunnerProfile('runner-uid-private', {
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'in_progress',
    operationalApprovalStatus: 'approved',
    fullName: 'Kondwani',
  });
  const contactPending = toPublicRunnerProfile('runner-uid-private', {
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'pending',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    fullName: 'Kondwani',
  });

  assert.equal(identityOnly.isVerified, false);
  assert.equal(operationsOnly.isVerified, false);
  assert.equal(contactPending.isVerified, false);
});
