const crypto = require('node:crypto');

function cleanText(value, maxLength) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength)
    : '';
}

function safeAvatarUrl(value) {
  const candidate = cleanText(value, 2048);
  if (!candidate) return null;

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function fallbackDisplayName(fullName) {
  const [firstName, ...remainingNames] = cleanText(fullName, 120).split(/\s+/).filter(Boolean);
  if (!firstName) return 'TUMA Runner';
  const lastName = remainingNames[remainingNames.length - 1];
  return lastName ? `${firstName} ${lastName[0]}.` : firstName;
}

function parsePromotionExpiryMs(promotedUntil) {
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
  if (promotedUntil && typeof promotedUntil === 'object') {
    if (typeof promotedUntil.toDate === 'function') {
      try {
        const date = promotedUntil.toDate();
        if (date instanceof Date) {
          const ms = date.getTime();
          return Number.isFinite(ms) ? ms : null;
        }
      } catch {}
    }
    if (typeof promotedUntil.seconds === 'number' && Number.isFinite(promotedUntil.seconds)) {
      const nanos =
        typeof promotedUntil.nanoseconds === 'number' && Number.isFinite(promotedUntil.nanoseconds)
          ? promotedUntil.nanoseconds
          : 0;
      const ms = promotedUntil.seconds * 1000 + Math.floor(nanos / 1_000_000);
      return Number.isFinite(ms) ? ms : null;
    }
  }
  return null;
}

function toPublicRunnerProfile(runnerId, data) {
  const displayName = cleanText(data.publicDisplayName, 50) || fallbackDisplayName(data.fullName);
  const rating = data.rating;
  const completedTasksCount = data.completedTasksCount;
  const transportMethod = cleanText(data.transportMethod || data.transport, 80);
  const promotedUntilMs = parsePromotionExpiryMs(data.promotedUntil);
  const isPromotedActive = Boolean(
    data.isPromoted && promotedUntilMs !== null && Number.isFinite(promotedUntilMs) && promotedUntilMs > Date.now()
  );
  const promotionPlan =
    isPromotedActive && ['daily', 'weekly', 'monthly'].includes(data.promotionPlan)
      ? data.promotionPlan
      : null;

  return {
    id: crypto.createHash('sha256').update(runnerId).digest('hex').slice(0, 20),
    displayName,
    avatarUrl: safeAvatarUrl(data.avatarUrl),
    bio: cleanText(data.publicBio, 280),
    isVerified: data.role === 'runner' &&
      data.accountStatus === 'active' &&
      data.contactVerificationStatus === 'verified' &&
      data.identityVerificationStatus === 'approved' &&
      data.operationalApprovalStatus === 'approved',
    isPromoted: isPromotedActive,
    promotionPlan,
    rating: typeof rating === 'number' && Number.isFinite(rating) && rating >= 0 && rating <= 5
      ? rating
      : null,
    completedTasksCount: Number.isSafeInteger(completedTasksCount) && completedTasksCount >= 0
      ? completedTasksCount
      : null,
    transportMethod: transportMethod || 'Not specified',
    cityHub: cleanText(data.cityHub, 40) || 'Not specified',
  };
}

module.exports = { toPublicRunnerProfile };
