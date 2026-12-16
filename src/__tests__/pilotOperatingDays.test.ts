/**
 * Pilot operating-days gate.
 *
 * The approved pilot window is **Monday–Saturday, 07:00–17:00 CAT**
 * (`docs/tuma-runner-pilot-operations-playbook.md`). `serviceHours` only models
 * time of day, so until this gate existed the platform happily accepted a
 * Sunday order and expected a runner to turn up for it — a commitment the
 * operations plan never made.
 *
 * Two paths needed covering, and only testing one of them would have left a
 * hole: a *scheduled* order carries its own date, while an *ASAP* order has no
 * date at all and must be judged against the day it is placed.
 */
import { describe, expect, it } from 'vitest';

const pilot = require('../../functions/pilot-availability.js');

const HOURS = ['morning', 'afternoon'];

// 2026-12-06 is a Sunday, 2026-12-07 a Monday, 2026-12-12 a Saturday.
const SUNDAY = new Date(2026, 11, 6, 10, 0);
const MONDAY = new Date(2026, 11, 7, 10, 0);
const SATURDAY = new Date(2026, 11, 12, 10, 0);

function check(overrides: Record<string, unknown>) {
  return pilot.validateScheduledTiming({
    serviceHours: HOURS,
    referenceDate: MONDAY,
    ...overrides,
  });
}

describe('pilot operating days', () => {
  it('accepts a scheduled order on a weekday inside service hours', () => {
    const result = check({ isScheduled: true, preferredDate: '2026-12-08', preferredTime: '10:00' });
    expect(result.valid).toBe(true);
  });

  it('accepts a scheduled order on a Saturday', () => {
    // 15:00, not 09:00: the reference clock is already 10:00 on that Saturday,
    // so an earlier time is correctly rejected as PAST_SCHEDULE_TIME.
    const result = check({
      isScheduled: true,
      preferredDate: '2026-12-12',
      preferredTime: '15:00',
      referenceDate: SATURDAY,
    });
    expect(result.valid).toBe(true);
  });

  it('refuses a scheduled order on a Sunday', () => {
    const result = check({
      isScheduled: true,
      preferredDate: '2026-12-06',
      preferredTime: '10:00',
      referenceDate: SUNDAY,
    });
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('OUTSIDE_OPERATING_DAYS');
    expect(result.errorMessage).toMatch(/Monday to Saturday/);
  });

  it('refuses a Sunday that is picked while scheduling from an earlier day', () => {
    const result = check({
      isScheduled: true,
      preferredDate: '2026-12-13',
      preferredTime: '09:00',
      referenceDate: SATURDAY,
    });
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('OUTSIDE_OPERATING_DAYS');
  });

  it('refuses an ASAP order placed on a Sunday', () => {
    const result = check({
      isScheduled: false,
      preferredTime: 'as soon as possible',
      referenceDate: SUNDAY,
    });
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('OUTSIDE_OPERATING_DAYS');
  });

  it('accepts an ASAP order on a Monday', () => {
    const result = check({
      isScheduled: false,
      preferredTime: 'as soon as possible',
      referenceDate: MONDAY,
    });
    expect(result.valid).toBe(true);
  });

  it('still enforces closed service hours independently of the day', () => {
    const result = check({
      isScheduled: false,
      preferredTime: 'as soon as possible',
      serviceHours: ['closed'],
    });
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('SERVICE_HOURS_CLOSED');
  });

  it('still rejects a time outside the operating window on an operating day', () => {
    const result = check({ isScheduled: false, preferredTime: '20:00' });
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('OUTSIDE_SERVICE_HOURS');
  });
});
