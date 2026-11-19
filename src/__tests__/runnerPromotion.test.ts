import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import {
  getActiveRunnerPromotionPlan,
  getRunnerPromotionDisplayLabel,
  isRunnerPromotionActive,
  parsePromotionExpiryMs,
} from '../lib/runnerPromotion';

const require = createRequire(import.meta.url);
const { toPublicRunnerProfile } = require('../../functions/public-runner-profile.js') as {
  toPublicRunnerProfile: (
    runnerId: string,
    data: Record<string, unknown>
  ) => {
    isPromoted: boolean;
    promotionPlan: 'daily' | 'weekly' | 'monthly' | null;
  };
};

describe('Runner promotion expiry consistency (Defect D)', () => {
  const fixedNow = Date.parse('2026-11-19T12:00:00.000Z');

  it('treats isPromoted: true with a future promotedUntil timestamp as active', () => {
    const profile = {
      isPromoted: true,
      promotionPlan: 'weekly' as const,
      promotedUntil: new Date(fixedNow + 3_600_000).toISOString(),
    };

    expect(isRunnerPromotionActive(profile, fixedNow)).toBe(true);
    expect(getActiveRunnerPromotionPlan(profile, fixedNow)).toBe('weekly');
    expect(getRunnerPromotionDisplayLabel(profile, fixedNow)).toBe('Promoted Runner');
  });

  it('treats isPromoted: true with a past promotedUntil timestamp as expired / Standard Listing', () => {
    const profile = {
      isPromoted: true,
      promotionPlan: 'daily' as const,
      promotedUntil: new Date(fixedNow - 1_000).toISOString(),
    };

    expect(isRunnerPromotionActive(profile, fixedNow)).toBe(false);
    expect(getActiveRunnerPromotionPlan(profile, fixedNow)).toBeNull();
    expect(getRunnerPromotionDisplayLabel(profile, fixedNow)).toBe('Standard Listing');
  });

  it('treats isPromoted: true with missing promotedUntil as inactive / Standard Listing', () => {
    for (const missing of [undefined, null, '']) {
      const profile = {
        isPromoted: true,
        promotionPlan: 'monthly' as const,
        promotedUntil: missing,
      };
      expect(isRunnerPromotionActive(profile, fixedNow)).toBe(false);
      expect(getActiveRunnerPromotionPlan(profile, fixedNow)).toBeNull();
      expect(getRunnerPromotionDisplayLabel(profile, fixedNow)).toBe('Standard Listing');
    }
  });

  it('treats isPromoted: true with invalid or unparseable promotedUntil as inactive / Standard Listing', () => {
    for (const invalid of ['not-a-date', Number.NaN, -100, {}, { seconds: Number.NaN }]) {
      const profile = {
        isPromoted: true,
        promotionPlan: 'weekly' as const,
        promotedUntil: invalid,
      };
      expect(parsePromotionExpiryMs(invalid)).toBeNull();
      expect(isRunnerPromotionActive(profile, fixedNow)).toBe(false);
      expect(getActiveRunnerPromotionPlan(profile, fixedNow)).toBeNull();
      expect(getRunnerPromotionDisplayLabel(profile, fixedNow)).toBe('Standard Listing');
    }
  });

  it('treats isPromoted: false or null profile as inactive even when promotedUntil is in the future', () => {
    const futureIso = new Date(fixedNow + 86_400_000).toISOString();
    expect(
      isRunnerPromotionActive({ isPromoted: false, promotedUntil: futureIso }, fixedNow)
    ).toBe(false);
    expect(
      getRunnerPromotionDisplayLabel({ isPromoted: false, promotedUntil: futureIso }, fixedNow)
    ).toBe('Standard Listing');
    expect(isRunnerPromotionActive(undefined, fixedNow)).toBe(false);
    expect(getRunnerPromotionDisplayLabel(null, fixedNow)).toBe('Standard Listing');
  });

  it('supports Firestore Timestamp-like objects and Date instances while rejecting exact boundary equality', () => {
    const futureSeconds = Math.floor((fixedNow + 60_000) / 1000);
    expect(
      isRunnerPromotionActive(
        { isPromoted: true, promotedUntil: { seconds: futureSeconds, nanoseconds: 0 } },
        fixedNow
      )
    ).toBe(true);
    expect(
      isRunnerPromotionActive(
        { isPromoted: true, promotedUntil: { toDate: () => new Date(fixedNow + 60_000) } },
        fixedNow
      )
    ).toBe(true);
    expect(
      isRunnerPromotionActive(
        { isPromoted: true, promotedUntil: new Date(fixedNow) },
        fixedNow
      )
    ).toBe(false);
  });

  it('matches public runner profile visibility rules in functions/public-runner-profile.js across active, expired, missing, and invalid states', () => {
    const now = Date.now();
    const cases = [
      {
        isPromoted: true,
        promotionPlan: 'weekly' as const,
        promotedUntil: new Date(now + 86_400_000).toISOString(),
      },
      {
        isPromoted: true,
        promotionPlan: 'daily' as const,
        promotedUntil: new Date(now - 86_400_000).toISOString(),
      },
      {
        isPromoted: true,
        promotionPlan: 'monthly' as const,
        promotedUntil: undefined,
      },
      {
        isPromoted: true,
        promotionPlan: 'weekly' as const,
        promotedUntil: 'invalid-timestamp',
      },
      {
        isPromoted: false,
        promotionPlan: 'daily' as const,
        promotedUntil: new Date(now + 86_400_000).toISOString(),
      },
    ];

    for (const c of cases) {
      const publicProj = toPublicRunnerProfile('runner-parity-check', {
        role: 'runner',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        fullName: 'Tadala Phiri',
        ...c,
      });

      expect(isRunnerPromotionActive(c, now)).toBe(publicProj.isPromoted);
      expect(getActiveRunnerPromotionPlan(c, now)).toBe(publicProj.promotionPlan);
      expect(getRunnerPromotionDisplayLabel(c, now)).toBe(
        publicProj.isPromoted ? 'Promoted Runner' : 'Standard Listing'
      );
    }
  });
});
