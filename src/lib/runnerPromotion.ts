import type { UserProfile } from '../types';

export type RunnerPromotionPlan = 'daily' | 'weekly' | 'monthly';

export type RunnerPromotionState = Pick<
  UserProfile,
  'isPromoted' | 'promotedUntil' | 'promotionPlan'
>;

/**
 * Parses a stored promotion expiry value into UTC epoch milliseconds.
 * Supports ISO date strings, finite epoch millisecond numbers, Date instances,
 * and Firestore Timestamp-like objects (`{ toDate() }` or `{ seconds, nanoseconds }`).
 * Returns `null` when missing, empty, or unparseable.
 */
export function parsePromotionExpiryMs(promotedUntil: unknown): number | null {
  if (promotedUntil === null || promotedUntil === undefined || promotedUntil === '') {
    return null;
  }

  if (typeof promotedUntil === 'number') {
    return Number.isFinite(promotedUntil) && promotedUntil > 0 ? promotedUntil : null;
  }

  if (promotedUntil instanceof Date) {
    const ms = promotedUntil.getTime();
    return Number.isFinite(ms) ? ms : null;
  }

  if (typeof promotedUntil === 'string') {
    const trimmed = promotedUntil.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? ms : null;
  }

  if (typeof promotedUntil === 'object') {
    const record = promotedUntil as {
      toDate?: () => Date;
      seconds?: unknown;
      nanoseconds?: unknown;
    };
    if (typeof record.toDate === 'function') {
      const date = record.toDate();
      if (date instanceof Date) {
        const ms = date.getTime();
        return Number.isFinite(ms) ? ms : null;
      }
    }
    if (typeof record.seconds === 'number' && Number.isFinite(record.seconds)) {
      const nanos =
        typeof record.nanoseconds === 'number' && Number.isFinite(record.nanoseconds)
          ? record.nanoseconds
          : 0;
      const ms = record.seconds * 1000 + Math.floor(nanos / 1_000_000);
      return Number.isFinite(ms) ? ms : null;
    }
  }

  return null;
}

/**
 * Determines whether a runner promotion is currently active.
 * Matches backend visibility rules in `functions/public-runner-profile.js`:
 * `isPromoted === true` AND `promotedUntil` parses to a valid future timestamp (`> nowMs`).
 */
export function isRunnerPromotionActive(
  profile: Pick<UserProfile, 'isPromoted' | 'promotedUntil'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!profile || profile.isPromoted !== true) {
    return false;
  }
  const promotedUntilMs = parsePromotionExpiryMs(profile.promotedUntil);
  return (
    promotedUntilMs !== null &&
    Number.isFinite(promotedUntilMs) &&
    promotedUntilMs > nowMs
  );
}

export function getActiveRunnerPromotionPlan(
  profile: Partial<RunnerPromotionState> | null | undefined,
  nowMs: number = Date.now()
): RunnerPromotionPlan | null {
  if (!isRunnerPromotionActive(profile, nowMs)) {
    return null;
  }
  const plan = profile?.promotionPlan;
  return plan === 'daily' || plan === 'weekly' || plan === 'monthly' ? plan : null;
}

export function getRunnerPromotionDisplayLabel(
  profile: Pick<UserProfile, 'isPromoted' | 'promotedUntil'> | null | undefined,
  nowMs: number = Date.now()
): 'Promoted Runner' | 'Standard Listing' {
  return isRunnerPromotionActive(profile, nowMs) ? 'Promoted Runner' : 'Standard Listing';
}
