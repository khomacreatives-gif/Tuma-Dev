/**
 * TUMA Server-Mediated Online Service Catalogue & Provider Moderation Logic
 * Used by both Netlify Functions (/api/online-catalogue, /api/online-provider-status)
 * and Firebase Cloud Functions to enforce authoritative provider verification.
 */

const ALLOWED_ONLINE_SERVICE_CATEGORIES = new Set([
  'business_corporate',
  'career_services',
  'design_creative',
  'admin_data',
  'research_learning',
]);

const ALLOWED_OPS_ROLES = new Set(['admin', 'operations_admin', 'super_admin']);
const ALLOWED_MODERATION_STATUSES = new Set(['under_review', 'approved', 'rejected', 'suspended']);

const DEFAULT_CATALOGUE_LIMIT = 20;
const MAX_CATALOGUE_LIMIT = 50;
const MAX_SCAN_ROUNDS = 4;
const MAX_SCAN_DOCS_PER_REQUEST = 200;
const SAFE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

class OnlineCatalogueError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.name = 'OnlineCatalogueError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function serializeTimestamp(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value.toDate === 'function') {
    const d = value.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
  }
  return null;
}

function validateCatalogueQuery({ categoryId, limit, cursor } = {}) {
  let normalizedCategory = 'all';
  if (categoryId !== undefined && categoryId !== null && categoryId !== '') {
    if (typeof categoryId !== 'string') {
      throw new OnlineCatalogueError(400, 'invalid-argument', 'Unsupported service category filter.');
    }
    const trimmed = categoryId.trim();
    if (trimmed !== '' && trimmed !== 'all') {
      if (!ALLOWED_ONLINE_SERVICE_CATEGORIES.has(trimmed)) {
        throw new OnlineCatalogueError(400, 'invalid-argument', 'Unsupported service category filter.');
      }
      normalizedCategory = trimmed;
    }
  }

  let normalizedLimit = DEFAULT_CATALOGUE_LIMIT;
  if (limit !== undefined && limit !== null && limit !== '') {
    let parsedLimit = NaN;
    if (typeof limit === 'number') {
      if (Number.isSafeInteger(limit)) {
        parsedLimit = limit;
      }
    } else if (typeof limit === 'string') {
      const trimmedLimit = limit.trim();
      if (/^[0-9]{1,3}$/.test(trimmedLimit)) {
        parsedLimit = Number.parseInt(trimmedLimit, 10);
      }
    }
    if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > MAX_CATALOGUE_LIMIT) {
      throw new OnlineCatalogueError(
        400,
        'invalid-argument',
        `Limit must be a whole number between 1 and ${MAX_CATALOGUE_LIMIT}.`
      );
    }
    normalizedLimit = parsedLimit;
  }

  let normalizedCursor = null;
  if (cursor !== undefined && cursor !== null && cursor !== '') {
    if (typeof cursor !== 'string' || !SAFE_ID_PATTERN.test(cursor.trim())) {
      throw new OnlineCatalogueError(400, 'invalid-argument', 'Invalid pagination cursor.');
    }
    normalizedCursor = cursor.trim();
  }

  return {
    categoryId: normalizedCategory,
    limit: normalizedLimit,
    cursor: normalizedCursor,
  };
}

function sanitizeStringArray(arr, maxItems = 25, maxLen = 200) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const item of arr) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed) {
        out.push(trimmed.slice(0, maxLen));
      }
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizePackages(rawPackages) {
  if (!Array.isArray(rawPackages)) return undefined;
  const packages = [];
  for (const pkg of rawPackages) {
    if (!isPlainObject(pkg)) continue;
    const price = Number(pkg.priceMWK);
    const deliveryDays = Number(pkg.deliveryDays);
    const revisions = Number(pkg.revisionsIncluded);
    if (
      typeof pkg.name !== 'string' ||
      !pkg.name.trim() ||
      !Number.isFinite(price) ||
      price < 5000
    ) {
      continue;
    }
    packages.push({
      name: pkg.name.trim().slice(0, 120),
      description: typeof pkg.description === 'string' ? pkg.description.trim().slice(0, 500) : '',
      priceMWK: Math.round(price),
      deliveryDays: Number.isFinite(deliveryDays) && deliveryDays >= 1 ? Math.round(deliveryDays) : 1,
      revisionsIncluded: Number.isFinite(revisions) && revisions >= 0 ? Math.round(revisions) : 0,
    });
    if (packages.length >= 10) break;
  }
  return packages.length > 0 ? packages : undefined;
}

function sanitizePortfolioSamples(rawSamples) {
  if (!Array.isArray(rawSamples)) return undefined;
  const samples = [];
  for (const item of rawSamples) {
    if (!isPlainObject(item)) continue;
    if (typeof item.title !== 'string' || typeof item.url !== 'string') continue;
    const title = item.title.trim().slice(0, 150);
    const url = item.url.trim().slice(0, 500);
    if (!title || !url) continue;
    if (!/^https?:\/\//i.test(url)) continue;
    samples.push({ title, url });
    if (samples.length >= 10) break;
  }
  return samples.length > 0 ? samples : undefined;
}

function toPublicOnlineListing(docId, listingData, profileData) {
  const providerDisplayName =
    typeof profileData?.professionalDisplayName === 'string' && profileData.professionalDisplayName.trim()
      ? profileData.professionalDisplayName.trim()
      : typeof listingData.providerName === 'string'
        ? listingData.providerName.trim()
        : 'Verified Provider';

  const avatarUrl =
    typeof profileData?.avatarUrl === 'string' && profileData.avatarUrl.trim()
      ? profileData.avatarUrl.trim()
      : typeof listingData.providerAvatarUrl === 'string' && listingData.providerAvatarUrl.trim()
        ? listingData.providerAvatarUrl.trim()
        : undefined;

  const rating =
    typeof profileData?.rating === 'number' && Number.isFinite(profileData.rating)
      ? profileData.rating
      : typeof listingData.providerRating === 'number' && Number.isFinite(listingData.providerRating)
        ? listingData.providerRating
        : undefined;

  const packages = sanitizePackages(listingData.packages);
  const portfolioSamples = sanitizePortfolioSamples(listingData.portfolioSamples);

  const projected = {
    id: docId,
    providerId: String(listingData.providerId),
    providerName: providerDisplayName,
    ...(avatarUrl ? { providerAvatarUrl: avatarUrl } : {}),
    ...(rating !== undefined ? { providerRating: rating } : {}),
    categoryId: String(listingData.categoryId),
    categoryTitle: typeof listingData.categoryTitle === 'string' ? listingData.categoryTitle : '',
    title: String(listingData.title),
    description: typeof listingData.description === 'string' ? listingData.description : '',
    scopeOfWork: typeof listingData.scopeOfWork === 'string' ? listingData.scopeOfWork : '',
    deliverables: sanitizeStringArray(listingData.deliverables),
    turnaroundTime: typeof listingData.turnaroundTime === 'string' ? listingData.turnaroundTime : '',
    startingPriceMWK: Math.round(Number(listingData.startingPriceMWK)),
    revisionsIncluded:
      typeof listingData.revisionsIncluded === 'number' && Number.isFinite(listingData.revisionsIncluded)
        ? Math.max(0, Math.round(listingData.revisionsIncluded))
        : 0,
    ...(packages ? { packages } : {}),
    ...(portfolioSamples ? { portfolioSamples } : {}),
    customerRequirements:
      typeof listingData.customerRequirements === 'string' ? listingData.customerRequirements : '',
    status: 'active',
    providerStatus: 'approved',
    createdAt: serializeTimestamp(listingData.createdAt),
    updatedAt: serializeTimestamp(listingData.updatedAt),
  };

  return projected;
}

function isAuthoritativeApprovedProfile(profileData, expectedProviderId) {
  if (!isPlainObject(profileData)) return false;
  if (profileData.status !== 'approved') return false;
  if (typeof profileData.uid === 'string' && profileData.uid !== expectedProviderId) return false;
  if (typeof profileData.id === 'string' && profileData.id !== expectedProviderId) return false;
  return true;
}

function isListingEpochValidForProfile(listingData, profileData) {
  const minValidVersion =
    Number.isSafeInteger(profileData?.minValidListingVersion) && profileData.minValidListingVersion >= 0
      ? profileData.minValidListingVersion
      : 0;
  const listingVersion =
    Number.isSafeInteger(listingData?.providerModerationVersion) &&
    listingData.providerModerationVersion >= 0
      ? listingData.providerModerationVersion
      : 0;
  return listingVersion >= minValidVersion;
}

function isEligiblePublicListingData(data, expectedCategoryId) {
  if (!isPlainObject(data)) return false;
  if (data.status !== 'active') return false;
  if (data.providerStatus !== 'approved') return false;
  if (typeof data.providerId !== 'string' || !SAFE_ID_PATTERN.test(data.providerId.trim())) {
    return false;
  }
  if (typeof data.title !== 'string' || !data.title.trim()) return false;
  if (typeof data.categoryId !== 'string' || !ALLOWED_ONLINE_SERVICE_CATEGORIES.has(data.categoryId)) {
    return false;
  }
  if (expectedCategoryId !== 'all' && data.categoryId !== expectedCategoryId) return false;
  if (typeof data.startingPriceMWK !== 'number' || !Number.isFinite(data.startingPriceMWK) || data.startingPriceMWK < 5000) {
    return false;
  }
  return true;
}

async function fetchProfilesMap(db, providerIds, profileCache) {
  const missingIds = [];
  for (const pid of providerIds) {
    if (!profileCache.has(pid)) {
      missingIds.push(pid);
    }
  }
  if (missingIds.length === 0) return;

  const profilesCol = db.collection('online_provider_profiles');
  for (let i = 0; i < missingIds.length; i += 100) {
    const chunkIds = missingIds.slice(i, i + 100);
    const refs = chunkIds.map((pid) => profilesCol.doc(pid));
    const snaps =
      typeof db.getAll === 'function'
        ? await db.getAll(...refs)
        : await Promise.all(refs.map((ref) => ref.get()));

    for (let j = 0; j < chunkIds.length; j += 1) {
      const pid = chunkIds[j];
      const snap = snaps[j];
      const exists = Boolean(snap && snap.exists);
      const data = exists && typeof snap.data === 'function' ? snap.data() : null;
      profileCache.set(pid, exists && isPlainObject(data) ? data : null);
    }
  }
}

async function listPublicOnlineListings({
  db,
  categoryId,
  limit,
  cursor,
  documentIdFieldPath = '__name__',
}) {
  if (!db || typeof db.collection !== 'function') {
    throw new Error('Database client is required.');
  }

  const params = validateCatalogueQuery({ categoryId, limit, cursor });
  const listings = [];
  const profileCache = new Map();

  let currentCursor = params.cursor;
  let scannedTotal = 0;
  let hasMore = false;
  let nextCursor = null;

  for (let round = 0; round < MAX_SCAN_ROUNDS; round += 1) {
    const remainingNeeded = params.limit - listings.length;
    const remainingBudget = MAX_SCAN_DOCS_PER_REQUEST - scannedTotal;
    if (remainingNeeded <= 0 || remainingBudget <= 0) {
      break;
    }

    const batchLimit = Math.min(
      Math.max(remainingNeeded * 2, remainingNeeded + 1),
      MAX_CATALOGUE_LIMIT,
      remainingBudget
    );

    let q = db
      .collection('online_service_listings')
      .where('status', '==', 'active')
      .where('providerStatus', '==', 'approved');

    if (params.categoryId !== 'all') {
      q = q.where('categoryId', '==', params.categoryId);
    }

    q = q.orderBy(documentIdFieldPath);

    if (currentCursor) {
      q = q.startAfter(currentCursor);
    }

    q = q.limit(batchLimit);

    const snap = await q.get();
    const docs = Array.isArray(snap?.docs) ? snap.docs : [];
    scannedTotal += docs.length;

    if (docs.length === 0) {
      hasMore = false;
      nextCursor = null;
      break;
    }

    const candidateProviderIds = new Set();
    for (const docSnap of docs) {
      const data = typeof docSnap.data === 'function' ? docSnap.data() : null;
      if (isPlainObject(data) && typeof data.providerId === 'string' && SAFE_ID_PATTERN.test(data.providerId.trim())) {
        candidateProviderIds.add(data.providerId.trim());
      }
    }

    await fetchProfilesMap(db, Array.from(candidateProviderIds), profileCache);

    let filledPageInBatch = false;
    for (let idx = 0; idx < docs.length; idx += 1) {
      const docSnap = docs[idx];
      const data = typeof docSnap.data === 'function' ? docSnap.data() : null;

      if (!isEligiblePublicListingData(data, params.categoryId)) {
        continue;
      }

      const providerId = data.providerId.trim();
      const profileData = profileCache.get(providerId);
      if (
        !isAuthoritativeApprovedProfile(profileData, providerId) ||
        !isListingEpochValidForProfile(data, profileData)
      ) {
        continue;
      }

      listings.push(toPublicOnlineListing(docSnap.id, data, profileData));

      if (listings.length >= params.limit) {
        filledPageInBatch = true;
        const moreInBatchOrCollection = idx < docs.length - 1 || docs.length === batchLimit;
        hasMore = moreInBatchOrCollection;
        nextCursor = moreInBatchOrCollection ? docSnap.id : null;
        break;
      }
    }

    if (filledPageInBatch) {
      break;
    }

    if (docs.length < batchLimit) {
      hasMore = false;
      nextCursor = null;
      break;
    }

    currentCursor = docs[docs.length - 1].id;
    // If we hit round/budget cap before exhausting collection, expose nextCursor safely
    hasMore = true;
    nextCursor = currentCursor;
  }

  return {
    listings,
    nextCursor: hasMore ? nextCursor : null,
    hasMore,
    limit: params.limit,
    categoryId: params.categoryId,
  };
}

const LISTING_PROPAGATION_CHUNK_SIZE = 200;
const LISTING_QUERY_PAGE_SIZE = 1000;
const MAX_RECOVERY_PAGE_LIMIT = 5000;
const MAX_LOGGED_LISTING_IDS = 25;
const MAX_RECOVERY_DOC_LISTING_IDS = 5000;

function buildSanitizedPublicProfile(
  providerUid,
  appData,
  existingProfData,
  nowIso,
  moderationVersion = 1,
  minValidListingVersion = 0
) {
  const preservedCreatedAt =
    (isPlainObject(existingProfData) && existingProfData.createdAt) ||
    appData.createdAt ||
    nowIso;

  const publicProfile = {
    id: providerUid,
    uid: providerUid,
    professionalDisplayName:
      typeof appData.professionalDisplayName === 'string'
        ? appData.professionalDisplayName.trim()
        : 'Verified Provider',
    bio: typeof appData.bio === 'string' ? appData.bio : '',
    city: typeof appData.city === 'string' ? appData.city : '',
    country: typeof appData.country === 'string' && appData.country ? appData.country : 'Malawi',
    expertiseAreas: Array.isArray(appData.expertiseAreas) ? appData.expertiseAreas : [],
    servicesOffered: Array.isArray(appData.servicesOffered) ? appData.servicesOffered : [],
    experienceSummary: typeof appData.experienceSummary === 'string' ? appData.experienceSummary : '',
    portfolioSamples: Array.isArray(appData.portfolioSamples) ? appData.portfolioSamples : [],
    preferredLanguage:
      typeof appData.preferredLanguage === 'string' && appData.preferredLanguage
        ? appData.preferredLanguage
        : 'English',
    availability: typeof appData.availability === 'string' ? appData.availability : '',
    rating: typeof appData.rating === 'number' && Number.isFinite(appData.rating) ? appData.rating : 5.0,
    completedProjectsCount:
      typeof appData.completedProjectsCount === 'number' && Number.isFinite(appData.completedProjectsCount)
        ? appData.completedProjectsCount
        : 0,
    status: 'approved',
    moderationVersion,
    minValidListingVersion,
    createdAt: preservedCreatedAt,
    updatedAt: nowIso,
  };

  if (typeof appData.avatarUrl === 'string' && appData.avatarUrl.trim()) {
    publicProfile.avatarUrl = appData.avatarUrl.trim();
  }

  return publicProfile;
}

function resolveAuthoritativeModerationState(appSnap, profSnap) {
  const rawProfVersion = profSnap.exists ? profSnap.get('moderationVersion') : undefined;
  const rawAppVersion = appSnap.exists ? appSnap.get('moderationVersion') : undefined;
  const profVersion = Number.isSafeInteger(rawProfVersion) && rawProfVersion >= 0 ? rawProfVersion : 0;
  const appVersion = Number.isSafeInteger(rawAppVersion) && rawAppVersion >= 0 ? rawAppVersion : 0;
  const version = Math.max(profVersion, appVersion);
  const rawProfMinValid = profSnap.exists ? profSnap.get('minValidListingVersion') : undefined;
  const rawAppMinValid = appSnap.exists ? appSnap.get('minValidListingVersion') : undefined;
  const profMinValid = Number.isSafeInteger(rawProfMinValid) && rawProfMinValid >= 0 ? rawProfMinValid : 0;
  const appMinValid = Number.isSafeInteger(rawAppMinValid) && rawAppMinValid >= 0 ? rawAppMinValid : 0;
  const minValidListingVersion = Math.max(profMinValid, appMinValid);
  const status = profSnap.exists
    ? profSnap.get('status')
    : appSnap.exists
      ? appSnap.get('status')
      : undefined;
  return { version, status, minValidListingVersion };
}

function classifyErrorCategory(err) {
  if (!err || typeof err !== 'object') return 'internal';
  if (typeof err.code === 'string' && err.code.trim()) {
    return err.code.trim().slice(0, 64);
  }
  if (typeof err.name === 'string' && err.name.trim()) {
    return err.name.trim().slice(0, 64);
  }
  return 'internal';
}

async function recordListingPropagationFailure({
  db,
  providerUid,
  actorUid,
  targetStatus,
  moderationVersion,
  failedChunkIndex,
  totalChunks,
  lastCommittedListingId = null,
  firstRemainingListingId = null,
  affectedListingIds,
  remainingListingIds,
  remainingListingIdsTruncated = false,
  errorCategory,
  timestamp,
}) {
  const recoveryDocId = `${providerUid}_v${moderationVersion}`;
  const isTruncated =
    Boolean(remainingListingIdsTruncated) || remainingListingIds.length > MAX_RECOVERY_DOC_LISTING_IDS;
  const structuredLogPayload = {
    providerUid,
    actorUid,
    requestedStatus: targetStatus,
    moderationVersion,
    failedChunkIndex,
    totalChunks,
    lastCommittedListingId,
    firstRemainingListingId,
    affectedListingsCount: affectedListingIds.length,
    affectedListingIds: affectedListingIds.slice(0, MAX_LOGGED_LISTING_IDS),
    affectedListingIdsTruncated: affectedListingIds.length > MAX_LOGGED_LISTING_IDS,
    remainingListingsCount: remainingListingIds.length,
    remainingListingIds: remainingListingIds.slice(0, MAX_LOGGED_LISTING_IDS),
    remainingListingIdsTruncated: remainingListingIds.length > MAX_LOGGED_LISTING_IDS || isTruncated,
    recoveryDocId,
    errorCategory,
    timestamp,
  };

  console.error(
    '[OnlineProviderModeration] Partial listing propagation failure:',
    JSON.stringify(structuredLogPayload)
  );

  try {
    const recoveryRef = db.collection('online_provider_moderation_recoveries').doc(recoveryDocId);
    await recoveryRef.set({
      providerUid,
      actorUid,
      requestedStatus: targetStatus,
      moderationVersion,
      failedChunkIndex,
      totalChunks,
      status: 'pending_recovery',
      lastCommittedListingId,
      firstRemainingListingId,
      affectedListingsCount: affectedListingIds.length,
      remainingListingsCount: remainingListingIds.length,
      remainingListingIds: remainingListingIds.slice(0, MAX_RECOVERY_DOC_LISTING_IDS),
      remainingListingIdsTruncated: isTruncated,
      errorCategory,
      recordedAt: timestamp,
    });
  } catch (recoveryWriteErr) {
    console.error(
      '[OnlineProviderModeration] Failed to write recovery record:',
      JSON.stringify({
        providerUid,
        moderationVersion,
        recoveryDocId,
        errorCategory: classifyErrorCategory(recoveryWriteErr),
        timestamp,
      })
    );
  }
}

async function propagateListingsInChunks({
  db,
  providerUid,
  actorUid,
  targetStatus,
  assignedVersion,
  listingIds,
  nowIso,
  chunkIndexOffset = 0,
  initialLastCommittedListingId = null,
  hasMorePagesAfterCurrent = false,
}) {
  if (!Array.isArray(listingIds) || listingIds.length === 0) {
    return {
      updatedCount: 0,
      lastCommittedListingId: initialLastCommittedListingId,
      totalChunks: 0,
    };
  }

  const appRef = db.collection('online_provider_applications').doc(`op-app-${providerUid}`);
  const profRef = db.collection('online_provider_profiles').doc(providerUid);
  const chunks = [];
  for (let i = 0; i < listingIds.length; i += LISTING_PROPAGATION_CHUNK_SIZE) {
    chunks.push(listingIds.slice(i, i + LISTING_PROPAGATION_CHUNK_SIZE));
  }

  let updatedCount = 0;
  let lastCommittedListingId = initialLastCommittedListingId;
  const totalChunks = chunks.length;

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    const chunkListingIds = chunks[chunkIndex];
    try {
      const chunkUpdatedCount = await db.runTransaction(async (transaction) => {
        const [profSnap, appSnap] = await Promise.all([
          transaction.get(profRef),
          transaction.get(appRef),
        ]);

        const authoritative = resolveAuthoritativeModerationState(appSnap, profSnap);

        // If authoritative profile exists, its moderationVersion and status must strictly match.
        // If authoritative profile does not exist (non-approved applicant), appSnap must match and profile must still be absent.
        if (profSnap.exists) {
          if (
            authoritative.version !== assignedVersion ||
            profSnap.get('status') !== targetStatus
          ) {
            throw new OnlineCatalogueError(
              409,
              'aborted',
              'Provider moderation was superseded by a newer administrator decision.'
            );
          }
        } else if (
          targetStatus === 'approved' ||
          !appSnap.exists ||
          appSnap.get('moderationVersion') !== assignedVersion ||
          appSnap.get('status') !== targetStatus
        ) {
          throw new OnlineCatalogueError(
            409,
            'aborted',
            'Provider moderation was superseded by a newer administrator decision.'
          );
        }

        const listingRefs = chunkListingIds.map((id) =>
          db.collection('online_service_listings').doc(id)
        );
        const listingSnaps =
          typeof transaction.getAll === 'function'
            ? await transaction.getAll(...listingRefs)
            : await Promise.all(listingRefs.map((ref) => transaction.get(ref)));

        const minValidListingVersion = authoritative.minValidListingVersion || 0;
        let chunkWrites = 0;
        for (let idx = 0; idx < listingSnaps.length; idx += 1) {
          const snap = listingSnaps[idx];
          if (!snap || !snap.exists) continue;
          const data = typeof snap.data === 'function' ? snap.data() : null;
          if (!isPlainObject(data) || data.providerId !== providerUid) continue;

          if (targetStatus === 'approved') {
            const listingVersion =
              Number.isSafeInteger(data.providerModerationVersion) &&
              data.providerModerationVersion >= 0
                ? data.providerModerationVersion
                : 0;
            if (listingVersion < minValidListingVersion || data.status === 'suspended') {
              // Reconcile/quarantine stale pre-suspension or suspended listings so reapproval never exposes them
              transaction.update(listingRefs[idx], {
                status: 'suspended',
                providerStatus: 'suspended',
                updatedAt: nowIso,
              });
            } else {
              transaction.update(listingRefs[idx], {
                providerStatus: 'approved',
                updatedAt: nowIso,
              });
            }
          } else {
            transaction.update(listingRefs[idx], {
              status: 'suspended',
              providerStatus: targetStatus,
              updatedAt: nowIso,
            });
          }
          chunkWrites += 1;
        }

        return chunkWrites;
      });

      updatedCount += chunkUpdatedCount;
      lastCommittedListingId = chunkListingIds[chunkListingIds.length - 1] || lastCommittedListingId;
    } catch (err) {
      if (err instanceof OnlineCatalogueError && err.code === 'aborted') {
        console.warn(
          '[OnlineProviderModeration] Stale listing propagation aborted:',
          JSON.stringify({
            providerUid,
            actorUid,
            requestedStatus: targetStatus,
            moderationVersion: assignedVersion,
            abortedChunkIndex: chunkIndexOffset + chunkIndex,
            totalChunks: hasMorePagesAfterCurrent ? null : chunkIndexOffset + totalChunks,
            timestamp: new Date().toISOString(),
          })
        );
        throw err;
      }

      const remainingListingIds = chunks.slice(chunkIndex).flat();
      await recordListingPropagationFailure({
        db,
        providerUid,
        actorUid,
        targetStatus,
        moderationVersion: assignedVersion,
        failedChunkIndex: chunkIndexOffset + chunkIndex,
        totalChunks: hasMorePagesAfterCurrent ? null : chunkIndexOffset + totalChunks,
        lastCommittedListingId,
        firstRemainingListingId: chunkListingIds[0] || null,
        affectedListingIds: chunkListingIds,
        remainingListingIds,
        remainingListingIdsTruncated:
          remainingListingIds.length > MAX_RECOVERY_DOC_LISTING_IDS || hasMorePagesAfterCurrent,
        errorCategory: classifyErrorCategory(err),
        timestamp: new Date().toISOString(),
      });

      throw new OnlineCatalogueError(
        500,
        'internal',
        'Authoritative provider status was updated, but some service listings could not be updated. Retry moderation or run listing recovery.'
      );
    }
  }

  return {
    updatedCount,
    lastCommittedListingId,
    totalChunks,
  };
}

async function queryProviderListingPage({
  db,
  providerUid,
  cursor = null,
  pageSize = LISTING_QUERY_PAGE_SIZE,
  documentIdFieldPath = '__name__',
}) {
  let q = db
    .collection('online_service_listings')
    .where('providerId', '==', providerUid)
    .orderBy(documentIdFieldPath);

  if (cursor) {
    q = q.startAfter(cursor);
  }

  q = q.limit(pageSize + 1);
  const snap = await q.get();
  const rawDocs = Array.isArray(snap?.docs) ? snap.docs : [];
  const hasMore = rawDocs.length > pageSize;
  const pageDocs = hasMore ? rawDocs.slice(0, pageSize) : rawDocs;

  return {
    listingIds: pageDocs.map((d) => d.id),
    hasMore,
    nextCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1].id : cursor,
  };
}

async function updateOnlineProviderStatusServer({
  actorUid,
  providerUid,
  status,
  adminNotes = '',
  db,
  documentIdFieldPath = '__name__',
  serverTimestamp = () => new Date().toISOString(),
  nowIso = new Date().toISOString(),
}) {
  if (!actorUid || typeof actorUid !== 'string') {
    throw new OnlineCatalogueError(401, 'unauthenticated', 'Administrator authentication is required.');
  }

  if (typeof providerUid !== 'string' || !SAFE_ID_PATTERN.test(providerUid.trim())) {
    throw new OnlineCatalogueError(400, 'invalid-argument', 'A valid provider user ID is required.');
  }
  const cleanProviderUid = providerUid.trim();

  if (typeof status !== 'string' || !ALLOWED_MODERATION_STATUSES.has(status)) {
    throw new OnlineCatalogueError(400, 'invalid-argument', 'Unsupported provider moderation status.');
  }

  if (adminNotes !== undefined && adminNotes !== null && typeof adminNotes !== 'string') {
    throw new OnlineCatalogueError(400, 'invalid-argument', 'Admin notes must be a string.');
  }
  const cleanedNotes = typeof adminNotes === 'string' ? adminNotes.trim().slice(0, 2000) : '';

  const actorRef = db.collection('users').doc(actorUid);
  const appRef = db.collection('online_provider_applications').doc(`op-app-${cleanProviderUid}`);
  const profRef = db.collection('online_provider_profiles').doc(cleanProviderUid);

  // Step 1: Authoritative transactional transition with server-assigned moderationVersion
  const { moderationVersion } = await db.runTransaction(async (transaction) => {
    const [actorSnap, appSnap, profSnap] = await Promise.all([
      transaction.get(actorRef),
      transaction.get(appRef),
      transaction.get(profRef),
    ]);

    if (
      !actorSnap.exists ||
      !ALLOWED_OPS_ROLES.has(actorSnap.get('role')) ||
      actorSnap.get('accountStatus') !== 'active'
    ) {
      throw new OnlineCatalogueError(
        403,
        'permission-denied',
        'An active TUMA Operations administrator account is required.'
      );
    }

    if (!appSnap.exists) {
      throw new OnlineCatalogueError(404, 'not-found', 'Online provider application not found.');
    }

    const appData = appSnap.data() || {};
    const existingProfData = profSnap.exists ? profSnap.data() : null;
    const {
      version: currentVersion,
      minValidListingVersion: currentMinValidVersion,
    } = resolveAuthoritativeModerationState(appSnap, profSnap);
    const nextVersion = currentVersion + 1;
    const reviewedTimestamp = serverTimestamp();

    // Advance minValidListingVersion strictly past any prior epoch whenever suspended/rejected
    // so listings created before or during suspension can never become visible upon later reapproval.
    let nextMinValidVersion = currentMinValidVersion;
    if (status === 'suspended' || status === 'rejected') {
      nextMinValidVersion = Math.max(currentMinValidVersion, nextVersion + 1);
    } else if (status === 'approved') {
      const priorRevoked =
        (existingProfData && (existingProfData.status === 'suspended' || existingProfData.status === 'rejected')) ||
        appData.status === 'suspended' ||
        appData.status === 'rejected';
      if (priorRevoked || currentMinValidVersion > 0) {
        nextMinValidVersion = Math.max(currentMinValidVersion, nextVersion);
      }
    }

    const appUpdate = {
      status,
      adminNotes: cleanedNotes,
      moderationVersion: nextVersion,
      minValidListingVersion: nextMinValidVersion,
      reviewedBy: actorUid,
      reviewedAt: reviewedTimestamp,
      updatedAt: nowIso,
      ...(status === 'rejected' ? { rejectionReason: cleanedNotes } : {}),
      ...(status === 'suspended' ? { suspensionReason: cleanedNotes } : {}),
      ...(status === 'approved' ? { approvedBy: actorUid, approvedAt: reviewedTimestamp } : {}),
    };

    transaction.update(appRef, appUpdate);

    if (status === 'approved') {
      const publicProfile = buildSanitizedPublicProfile(
        cleanProviderUid,
        appData,
        existingProfData,
        nowIso,
        nextVersion,
        nextMinValidVersion
      );
      transaction.set(profRef, publicProfile);
    } else if (profSnap.exists) {
      transaction.update(profRef, {
        status,
        moderationVersion: nextVersion,
        minValidListingVersion: nextMinValidVersion,
        updatedAt: nowIso,
      });
    }

    return { moderationVersion: nextVersion };
  });

  // Step 2: Paginated query across provider listings + version-guarded chunk transactions
  let pageCursor = null;
  let lastCommittedListingId = null;
  let updatedListingsCount = 0;
  let chunkIndexOffset = 0;

  while (true) {
    const page = await queryProviderListingPage({
      db,
      providerUid: cleanProviderUid,
      cursor: pageCursor,
      pageSize: LISTING_QUERY_PAGE_SIZE,
      documentIdFieldPath,
    });

    if (page.listingIds.length === 0) {
      break;
    }

    const pageResult = await propagateListingsInChunks({
      db,
      providerUid: cleanProviderUid,
      actorUid,
      targetStatus: status,
      assignedVersion: moderationVersion,
      listingIds: page.listingIds,
      nowIso,
      chunkIndexOffset,
      initialLastCommittedListingId: lastCommittedListingId,
      hasMorePagesAfterCurrent: page.hasMore,
    });

    updatedListingsCount += pageResult.updatedCount;
    lastCommittedListingId = pageResult.lastCommittedListingId;
    chunkIndexOffset += pageResult.totalChunks;

    if (!page.hasMore) {
      break;
    }
    pageCursor = page.nextCursor;
  }

  return {
    success: true,
    providerUid: cleanProviderUid,
    status,
    moderationVersion,
    updatedListingsCount,
  };
}

async function recoverOnlineProviderListings({
  actorUid,
  providerUid,
  expectedModerationVersion,
  listingIds,
  cursor,
  maxListingsPerRun,
  documentIdFieldPath = '__name__',
  db,
  nowIso = new Date().toISOString(),
}) {
  if (!actorUid || typeof actorUid !== 'string') {
    throw new OnlineCatalogueError(401, 'unauthenticated', 'Administrator authentication is required.');
  }

  if (typeof providerUid !== 'string' || !SAFE_ID_PATTERN.test(providerUid.trim())) {
    throw new OnlineCatalogueError(400, 'invalid-argument', 'A valid provider user ID is required.');
  }
  const cleanProviderUid = providerUid.trim();

  if (
    !Number.isSafeInteger(expectedModerationVersion) ||
    expectedModerationVersion < 1
  ) {
    throw new OnlineCatalogueError(
      400,
      'invalid-argument',
      'A valid positive integer expectedModerationVersion is required for recovery.'
    );
  }

  let normalizedCursor = null;
  let hasExplicitCursor = false;
  if (cursor !== undefined && cursor !== null && cursor !== '') {
    if (typeof cursor !== 'string' || !SAFE_ID_PATTERN.test(cursor.trim())) {
      throw new OnlineCatalogueError(400, 'invalid-argument', 'Invalid pagination cursor.');
    }
    normalizedCursor = cursor.trim();
    hasExplicitCursor = true;
  }

  let runBudget = null;
  if (maxListingsPerRun !== undefined && maxListingsPerRun !== null && maxListingsPerRun !== '') {
    if (
      !Number.isSafeInteger(maxListingsPerRun) ||
      maxListingsPerRun < 1 ||
      maxListingsPerRun > MAX_RECOVERY_PAGE_LIMIT
    ) {
      throw new OnlineCatalogueError(
        400,
        'invalid-argument',
        `maxListingsPerRun must be a whole number between 1 and ${MAX_RECOVERY_PAGE_LIMIT}.`
      );
    }
    runBudget = maxListingsPerRun;
  }

  const actorSnap = await db.collection('users').doc(actorUid).get();
  if (
    !actorSnap.exists ||
    !ALLOWED_OPS_ROLES.has(actorSnap.get('role')) ||
    actorSnap.get('accountStatus') !== 'active'
  ) {
    throw new OnlineCatalogueError(
      403,
      'permission-denied',
      'An active TUMA Operations administrator account is required.'
    );
  }

  const appRef = db.collection('online_provider_applications').doc(`op-app-${cleanProviderUid}`);
  const profRef = db.collection('online_provider_profiles').doc(cleanProviderUid);
  const [appSnap, profSnap] = await Promise.all([appRef.get(), profRef.get()]);

  if (!appSnap.exists) {
    throw new OnlineCatalogueError(404, 'not-found', 'Online provider application not found.');
  }

  const authoritative = resolveAuthoritativeModerationState(appSnap, profSnap);
  if (
    authoritative.version !== expectedModerationVersion ||
    typeof authoritative.status !== 'string' ||
    !ALLOWED_MODERATION_STATUSES.has(authoritative.status)
  ) {
    throw new OnlineCatalogueError(
      409,
      'aborted',
      'Recovery rejected: moderation version is obsolete or superseded by a newer decision.'
    );
  }

  if (listingIds !== undefined && listingIds !== null && !Array.isArray(listingIds)) {
    throw new OnlineCatalogueError(400, 'invalid-argument', 'listingIds must be an array of listing IDs.');
  }

  const recoveryDocId = `${cleanProviderUid}_v${expectedModerationVersion}`;
  const recoveryRef = db.collection('online_provider_moderation_recoveries').doc(recoveryDocId);
  let recoverySnap = null;
  try {
    recoverySnap = await recoveryRef.get();
  } catch (err) {
    console.warn(
      '[OnlineProviderModeration] Unable to read existing recovery record:',
      JSON.stringify({
        providerUid: cleanProviderUid,
        moderationVersion: expectedModerationVersion,
        recoveryDocId,
        errorCategory: classifyErrorCategory(err),
      })
    );
  }
  const recoveryData = recoverySnap && recoverySnap.exists && typeof recoverySnap.data === 'function'
    ? recoverySnap.data()
    : null;

  let updatedListingsCount = 0;
  let scannedListingsCount = 0;
  let chunkIndexOffset = 0;
  let scanCursor = hasExplicitCursor
    ? normalizedCursor
    : typeof recoveryData?.lastCommittedListingId === 'string' && recoveryData.lastCommittedListingId
      ? recoveryData.lastCommittedListingId
      : null;
  let hasMore = false;
  let shouldPaginateQuery = true;

  if (Array.isArray(listingIds) && listingIds.length > 0 && !hasExplicitCursor) {
    const deduped = new Set();
    for (const id of listingIds) {
      if (typeof id !== 'string' || !SAFE_ID_PATTERN.test(id.trim())) {
        throw new OnlineCatalogueError(400, 'invalid-argument', 'Invalid listing ID in recovery list.');
      }
      deduped.add(id.trim());
    }
    const sortedExplicitIds = Array.from(deduped).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const tailAfterExplicit = sortedExplicitIds[sortedExplicitIds.length - 1] || null;
    const isRecoveryDocTruncated = recoveryData?.remainingListingIdsTruncated === true;

    const explicitRes = await propagateListingsInChunks({
      db,
      providerUid: cleanProviderUid,
      actorUid,
      targetStatus: authoritative.status,
      assignedVersion: expectedModerationVersion,
      listingIds: sortedExplicitIds,
      nowIso,
      chunkIndexOffset,
      initialLastCommittedListingId: scanCursor,
      hasMorePagesAfterCurrent: isRecoveryDocTruncated,
    });
    updatedListingsCount += explicitRes.updatedCount;
    scannedListingsCount += sortedExplicitIds.length;
    chunkIndexOffset += explicitRes.totalChunks;

    if (isRecoveryDocTruncated && tailAfterExplicit) {
      // Recovery doc list was capped at MAX_RECOVERY_DOC_LISTING_IDS (5000); continue paginated scan past it
      scanCursor = tailAfterExplicit;
      shouldPaginateQuery = true;
    } else {
      shouldPaginateQuery = false;
      hasMore = false;
      scanCursor = null;
    }
  }

  if (shouldPaginateQuery) {
    while (true) {
      const remainingBudget =
        runBudget !== null ? Math.max(0, runBudget - scannedListingsCount) : LISTING_QUERY_PAGE_SIZE;
      if (runBudget !== null && remainingBudget === 0) {
        // Probe if more documents remain beyond scanCursor so exact hasMore is returned
        const probe = await queryProviderListingPage({
          db,
          providerUid: cleanProviderUid,
          cursor: scanCursor,
          pageSize: 1,
          documentIdFieldPath,
        });
        hasMore = probe.listingIds.length > 0;
        break;
      }

      const pageSize = Math.min(LISTING_QUERY_PAGE_SIZE, remainingBudget);
      const page = await queryProviderListingPage({
        db,
        providerUid: cleanProviderUid,
        cursor: scanCursor,
        pageSize,
        documentIdFieldPath,
      });

      if (page.listingIds.length === 0) {
        hasMore = false;
        scanCursor = null;
        break;
      }

      const pageResult = await propagateListingsInChunks({
        db,
        providerUid: cleanProviderUid,
        actorUid,
        targetStatus: authoritative.status,
        assignedVersion: expectedModerationVersion,
        listingIds: page.listingIds,
        nowIso,
        chunkIndexOffset,
        initialLastCommittedListingId: scanCursor,
        hasMorePagesAfterCurrent: page.hasMore,
      });

      updatedListingsCount += pageResult.updatedCount;
      scannedListingsCount += page.listingIds.length;
      chunkIndexOffset += pageResult.totalChunks;
      scanCursor = page.nextCursor;
      hasMore = page.hasMore;

      if (hasMore && recoverySnap && recoverySnap.exists) {
        try {
          await recoveryRef.update({
            lastCommittedListingId: scanCursor,
            updatedAt: nowIso,
          });
        } catch (err) {
          console.warn(
            '[OnlineProviderModeration] Failed to update recovery cursor checkpoint:',
            JSON.stringify({
              providerUid: cleanProviderUid,
              moderationVersion: expectedModerationVersion,
              recoveryDocId,
              errorCategory: classifyErrorCategory(err),
            })
          );
        }
      }

      if (!hasMore) {
        scanCursor = null;
        break;
      }

      if (runBudget !== null && scannedListingsCount >= runBudget) {
        break;
      }
    }
  }

  if (!hasMore && recoverySnap && recoverySnap.exists) {
    try {
      await recoveryRef.update({
        status: 'resolved',
        lastCommittedListingId: null,
        resolvedAt: nowIso,
        resolvedBy: actorUid,
      });
    } catch (err) {
      console.warn(
        '[OnlineProviderModeration] Failed to mark recovery record resolved:',
        JSON.stringify({
          providerUid: cleanProviderUid,
          moderationVersion: expectedModerationVersion,
          recoveryDocId,
          errorCategory: classifyErrorCategory(err),
        })
      );
    }
  }

  return {
    success: true,
    providerUid: cleanProviderUid,
    status: authoritative.status,
    moderationVersion: expectedModerationVersion,
    updatedListingsCount,
    scannedListingsCount,
    nextCursor: hasMore ? scanCursor : null,
    hasMore,
    recoveryStatus: hasMore ? 'in_progress' : 'resolved',
  };
}

module.exports = {
  ALLOWED_ONLINE_SERVICE_CATEGORIES,
  ALLOWED_OPS_ROLES,
  ALLOWED_MODERATION_STATUSES,
  DEFAULT_CATALOGUE_LIMIT,
  MAX_CATALOGUE_LIMIT,
  MAX_SCAN_ROUNDS,
  MAX_SCAN_DOCS_PER_REQUEST,
  LISTING_PROPAGATION_CHUNK_SIZE,
  LISTING_QUERY_PAGE_SIZE,
  MAX_LOGGED_LISTING_IDS,
  MAX_RECOVERY_DOC_LISTING_IDS,
  OnlineCatalogueError,
  validateCatalogueQuery,
  toPublicOnlineListing,
  listPublicOnlineListings,
  buildSanitizedPublicProfile,
  updateOnlineProviderStatusServer,
  recoverOnlineProviderListings,
};
