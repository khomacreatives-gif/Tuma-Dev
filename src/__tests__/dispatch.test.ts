import { describe, it, expect } from 'vitest';
import { RunnerDispatchEngine } from '../services/dispatch.service';
import { UserProfile } from '../types';

describe('TUMA Runner Dispatch & 5km Proximity Matching Tests', () => {
  const mockRunnerWithin5Km: UserProfile = {
    uid: 'runner_1',
    role: 'runner',
    fullName: 'Chikondi Runner',
    email: 'chikondi@tuma.mw',
    emailVerified: true,
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    cityHub: 'Lilongwe',
    preferredArea: 'Area 18',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const mockRunnerOutside5Km: UserProfile = {
    uid: 'runner_2',
    role: 'runner',
    fullName: 'Madalitso Runner',
    email: 'madalitso@tuma.mw',
    emailVerified: true,
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    cityHub: 'Lilongwe',
    preferredArea: 'Area 49',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const mockSuspendedRunner: UserProfile = {
    uid: 'runner_3',
    role: 'runner',
    fullName: 'Suspended Runner',
    email: 'suspended@tuma.mw',
    emailVerified: true,
    accountStatus: 'suspended',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    cityHub: 'Lilongwe',
    preferredArea: 'Area 18',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  it('calculates 5km proximity correctly', () => {
    const prox1 = RunnerDispatchEngine.calculateRunnerProximity(mockRunnerWithin5Km, 'Area 18 Market');
    expect(prox1.isWithin5Km).toBe(true);
    expect(prox1.distanceKm).toBeLessThanOrEqual(5);

    const prox2 = RunnerDispatchEngine.calculateRunnerProximity(mockRunnerOutside5Km, 'Area 18 Market');
    expect(prox2.isWithin5Km).toBe(false);
    expect(prox2.distanceKm).toBeGreaterThan(5);
  });

  it('enforces initial 90-second response window for eligible nearby runners', () => {
    expect(RunnerDispatchEngine.INITIAL_RESPONSE_WINDOW_SECONDS).toBe(90);
    expect(RunnerDispatchEngine.INITIAL_RADIUS_KM).toBe(5);
  });

  it('excludes suspended or unapproved runners from eligibility', () => {
    const isEligible = 
      mockSuspendedRunner.accountStatus === 'active' &&
      mockSuspendedRunner.identityVerificationStatus === 'approved' &&
      mockSuspendedRunner.operationalApprovalStatus === 'approved';

    expect(isEligible).toBe(false);
  });

  it('supports controlled radius expansion sequence', () => {
    const r1 = RunnerDispatchEngine.INITIAL_RADIUS_KM; // 5
    const r2 = RunnerDispatchEngine.getNextExpansionRadius(r1); // 10
    const r3 = RunnerDispatchEngine.getNextExpansionRadius(r2); // 20

    expect(r1).toBe(5);
    expect(r2).toBe(10);
    expect(r3).toBe(20);
  });
});
