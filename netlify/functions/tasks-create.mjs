/**
 * TUMA Netlify Serverless Function: Server-Validated Task Creation (/api/tasks-create)
 *
 * Single authoritative customer task creation boundary:
 * - Verifies active, email-verified Firebase customer identity.
 * - Fails closed (503) if central `/pilotConfigurations/current` is missing or malformed.
 * - Validates city, canonical pickup/dropoff areas & landmarks, category, schedule, Malawi (+265) phone,
 *   non-empty description/title, travelDistanceRange, urgency, paymentPreference, and item budget rules.
 * - Computes authoritative service fare & breakdown server-side (never trusts client fare or PIN).
 * - Generates CSPRNG 4-digit handover PIN, commits public task + private secret atomically via db.batch(),
 *   and never returns plaintext securityPin in HTTP JSON responses.
 * - Implements idempotency via `Idempotency-Key` header: replays original task on duplicate key with
 *   identical payload/customer; returns 409 on payload or customer conflict; fails closed (500) on
 *   replay integrity violations (missing task, missing secret, mismatched hashes, wrong customer).
 */
import crypto from 'node:crypto';

import paymentPricing from '../../functions/payment-pricing.js';
import pilotAvailability from '../../functions/pilot-availability.js';
import { ServerAuthError, getAdminDb, getAdminDbAdminSDK, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';

class TaskRepositoryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TaskRepositoryError';
    this.code = code;
  }
}

const { calculateAuthoritativeServiceFare, checkQuotedFareAgainstAuthoritative } = paymentPricing;

const {
  ALLOWED_PAYMENT_PREFERENCES,
  ALLOWED_TRAVEL_DISTANCE_RANGES,
  ALLOWED_URGENCY_VALUES,
  buildCanonicalServerTask,
  evaluatePilotAvailability,
  isValidMalawiPhone,
  mapCategoryIdToDisplayName,
  parseStrictPilotConfiguration,
} = pilotAvailability;

function hashSecurityPin(pin) {
  return crypto.createHash('sha256').update(String(pin).trim()).digest('hex');
}

function hashPayload(payload) {
  const normalized = normalizePayloadForIdempotency(payload);
  return crypto.createHash('sha256').update(JSON.stringify(normalized, Object.keys(normalized).sort())).digest('hex');
}

function normalizePayloadForIdempotency(payload) {
  const { estimatedFareMWK, securityPin, customerId, ...rest } = payload;
  const normalized = { ...rest };
  if (normalized.pickup) {
    normalized.pickup = { ...normalized.pickup };
  }
  if (normalized.destination) {
    normalized.destination = { ...normalized.destination };
  }
  return normalized;
}

function getIdempotencyKey(req) {
  return req.headers.get('Idempotency-Key') || req.headers.get('idempotency-key') || '';
}

export function createTasksCreateHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
  getAdminTransactionDb = getAdminDbAdminSDK,
} = {}) {
  return async function handleTasksCreate(req) {
    if (!req || typeof req.method !== 'string') {
      return jsonResponse(400, { success: false, message: 'Invalid request.' });
    }

    if (req.method !== 'POST') {
      return jsonResponse(405, { success: false, message: 'Method Not Allowed' });
    }

    let authUser;
    try {
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireActive: true,
        requireVerifiedEmail: true,
        allowedRoles: ['customer'],
      });
    } catch (err) {
      if (err instanceof ServerAuthError) {
        return jsonResponse(err.statusCode, {
          success: false,
          error: err.code,
          message: err.message,
        });
      }
      return jsonResponse(401, {
        success: false,
        error: 'unauthenticated',
        message: 'Verified customer authentication is required.',
      });
    }

    let body = {};
    try {
      body = await req.json();
    } catch {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Invalid JSON request body.',
      });
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Task request payload must be a JSON object.',
      });
    }

    if (body.customerId !== undefined && body.customerId !== authUser.uid) {
      return jsonResponse(403, {
        success: false,
        error: 'FORBIDDEN_CUSTOMER_MISMATCH',
        message: 'Task customerId must match the authenticated customer account.',
      });
    }

    const cityHub = typeof body.cityHub === 'string' ? body.cityHub.trim() : '';
    if (!cityHub) {
      return jsonResponse(400, {
        success: false,
        error: 'UNSUPPORTED_CITY',
        message: 'A supported TUMA pilot city is required.',
      });
    }

    const pickupRawArea = typeof body.pickup?.area === 'string' ? body.pickup.area.trim() : '';
    const dropoffRawArea = typeof body.destination?.area === 'string' ? body.destination.area.trim() : '';
    const pickupLandmark = typeof body.pickup?.landmark === 'string' ? body.pickup.landmark.trim() : '';
    const dropoffLandmark = typeof body.destination?.landmark === 'string' ? body.destination.landmark.trim() : '';

    if (!pickupRawArea || !pickupLandmark) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_PICKUP',
        message: 'Both pickup area and recognizable pickup landmark are required.',
      });
    }
    if (!dropoffRawArea || !dropoffLandmark) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_DESTINATION',
        message: 'Both destination area and recognizable destination landmark are required.',
      });
    }

    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
    if (!isValidMalawiPhone(customerPhone)) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_PHONE',
        message: 'Please provide a valid Malawi contact phone number (+265...).',
      });
    }

    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!description) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_DESCRIPTION',
        message: 'Please provide clear instructions describing what you need done.',
      });
    }

    if (body.title !== undefined && typeof body.title !== 'string') {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_TITLE',
        message: 'Task title must be a text string.',
      });
    }

    const travelDistanceRange =
      body.travelDistanceRange === undefined ? 'short_trip' : body.travelDistanceRange;
    if (typeof travelDistanceRange !== 'string' || !ALLOWED_TRAVEL_DISTANCE_RANGES.has(travelDistanceRange)) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_TRAVEL_DISTANCE',
        message: 'Unsupported travel distance option.',
      });
    }

    const urgency = body.urgency === undefined ? 'standard' : body.urgency;
    if (typeof urgency !== 'string' || !ALLOWED_URGENCY_VALUES.has(urgency)) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_URGENCY',
        message: 'Unsupported urgency priority option.',
      });
    }

    const paymentPreference =
      body.paymentPreference === undefined ? 'mobile_money' : body.paymentPreference;
    if (typeof paymentPreference !== 'string' || !ALLOWED_PAYMENT_PREFERENCES.has(paymentPreference)) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_PAYMENT_PREFERENCE',
        message: 'Unsupported customer payment preference.',
      });
    }

    if (body.isScheduled !== undefined && typeof body.isScheduled !== 'boolean') {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_SCHEDULE_FLAG',
        message: 'isScheduled must be a boolean value.',
      });
    }
    const isScheduled = Boolean(body.isScheduled);

    if (body.hasItemBudget !== undefined && typeof body.hasItemBudget !== 'boolean') {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ITEM_BUDGET',
        message: 'hasItemBudget must be a boolean value.',
      });
    }
    const hasItemBudget = Boolean(body.hasItemBudget);

    const db = getDb();
    let parsedPilot;
    try {
      const pilotSnap = await db.collection('pilotConfigurations').doc('current').get();
      if (!pilotSnap.exists) {
        return jsonResponse(503, {
          success: false,
          error: 'PILOT_CONFIG_MISSING',
          message:
            'Central TUMA pilot availability configuration is not initialized. Customer ordering is currently paused.',
        });
      }
      parsedPilot = parseStrictPilotConfiguration(pilotSnap.data());
      if (!parsedPilot.valid) {
        return jsonResponse(503, {
          success: false,
          error: parsedPilot.errorCode || 'PILOT_CONFIG_MALFORMED',
          message:
            parsedPilot.errorMessage ||
            'Central TUMA pilot configuration is invalid. Customer ordering is currently paused.',
        });
      }
    } catch (err) {
      console.error('[TasksCreate] Could not read pilot configuration:', err);
      return jsonResponse(503, {
        success: false,
        error: 'PILOT_CONFIG_UNAVAILABLE',
        message: 'Unable to verify service availability right now. Ordering is temporarily paused.',
      });
    }

    const evaluation = evaluatePilotAvailability(parsedPilot.config, {
      city: cityHub,
      pickupArea: pickupRawArea,
      dropoffArea: dropoffRawArea,
      category: body.category,
      categoryTitle: body.categoryTitle,
      preferredTime: body.preferredTime,
      preferredDate: body.preferredDate,
      isScheduled,
    });

    if (!evaluation.allowed) {
      return jsonResponse(400, {
        success: false,
        error: evaluation.errorCode || 'PILOT_UNAVAILABLE',
        message: evaluation.errorMessage || 'This errand is not available under current TUMA operating settings.',
      });
    }

    const canonicalPickupArea = evaluation.canonicalPickupArea || pickupRawArea;
    const canonicalDropoffArea = evaluation.canonicalDropoffArea || dropoffRawArea;
    const canonicalCategory = evaluation.canonicalCategoryId || body.category;
    const canonicalCategoryTitle = mapCategoryIdToDisplayName(canonicalCategory);

    if (canonicalCategory === 'grocery_market' && hasItemBudget) {
      return jsonResponse(400, {
        success: false,
        error: 'PREPAID_ONLY_CATEGORY',
        message:
          'Prepaid Grocery Pickup orders must be arranged and paid directly with the store; runner item purchase budgets are not permitted.',
      });
    }

    let validatedItemBudgetMWK;
    if (hasItemBudget) {
      const parsedBudget = Number(body.itemBudgetMWK);
      if (!Number.isSafeInteger(parsedBudget) || parsedBudget <= 0) {
        return jsonResponse(400, {
          success: false,
          error: 'INVALID_ITEM_BUDGET',
          message: 'Please provide a valid positive integer item budget in MWK.',
        });
      }
      validatedItemBudgetMWK = parsedBudget;
    }

    let authoritativeFare;
    try {
      authoritativeFare = calculateAuthoritativeServiceFare({
        category: canonicalCategory,
        pickup: { area: canonicalPickupArea },
        destination: { area: canonicalDropoffArea },
        travelDistanceRange,
        urgency,
        // Handling inputs (same fields the client PricingEngine accepts).
        // Invalid values throw in the engine and surface as PRICING_ERROR.
        cargoWeightKg: body.cargoWeightKg,
        isFragile: body.isFragile === true,
        additionalStopsCount: body.additionalStopsCount,
      });
    } catch (pricingErr) {
      return jsonResponse(400, {
        success: false,
        error: 'PRICING_ERROR',
        message: pricingErr instanceof Error ? pricingErr.message : 'Unable to calculate authoritative task pricing.',
      });
    }

    // Price-drift guard: never charge a figure the customer did not see.
    // If the client sends the quote it displayed and it disagrees with the
    // authoritative fare, reject so the UI can re-confirm the new price.
    const quotedFareCheck = checkQuotedFareAgainstAuthoritative(body.quotedFareMWK, authoritativeFare);
    if (!quotedFareCheck.matches) {
      return jsonResponse(409, {
        success: false,
        error: 'PRICE_CHANGED',
        message: `The service fee for this errand is ${authoritativeFare.serviceFeeTotalMWK} MWK, which differs from the ${quotedFareCheck.quotedFareMWK ?? 'previously quoted'} MWK shown to you. Please review and confirm the updated price.`,
        authoritativeFareMWK: authoritativeFare.serviceFeeTotalMWK,
        quotedFareMWK: quotedFareCheck.quotedFareMWK,
      });
    }

    const idempotencyKey = getIdempotencyKey(req);
    const payloadHash = hashPayload(body);

    if (idempotencyKey) {
      const idempotencyRef = db.collection('taskSubmissionIdempotency').doc(idempotencyKey);
      const idempotencySnap = await idempotencyRef.get();

      if (idempotencySnap.exists) {
        const record = idempotencySnap.data();
        const storedCustomerId = record.customerId;
        const storedPayloadHash = record.payloadHash;
        const storedTaskId = record.taskId;
        const storedReferenceCode = record.referenceCode;

        if (storedCustomerId !== authUser.uid) {
          return jsonResponse(409, {
            success: false,
            error: 'IDEMPOTENCY_CUSTOMER_CONFLICT',
            message: 'This idempotency key was used by a different customer account.',
          });
        }

        if (storedPayloadHash !== payloadHash) {
          return jsonResponse(409, {
            success: false,
            error: 'IDEMPOTENCY_PAYLOAD_CONFLICT',
            message: 'This idempotency key was used with a different request payload.',
          });
        }

        try {
          const taskRef = db.collection('tasks').doc(storedTaskId);
          const taskSnap = await taskRef.get();
          if (!taskSnap.exists) {
            return jsonResponse(500, {
              success: false,
              error: 'IDEMPOTENCY_REPLAY_ERROR',
              message: 'Idempotency replay failed: original task document not found.',
            });
          }
          const taskData = taskSnap.data();

          const secretRef = taskRef.collection('secrets').doc('handover');
          const verificationRef = taskRef.collection('secrets').doc('handover_verification');
          const [secretSnap, verificationSnap] = await Promise.all([
            secretRef.get(),
            verificationRef.get(),
          ]);
          if (!secretSnap.exists) {
            return jsonResponse(500, {
              success: false,
              error: 'IDEMPOTENCY_REPLAY_ERROR',
              message: 'Idempotency replay failed: handover secret not found.',
            });
          }
          const secretData = secretSnap.data();

          if (secretData.taskId !== storedTaskId) {
            return jsonResponse(500, {
              success: false,
              error: 'IDEMPOTENCY_REPLAY_ERROR',
              message: 'Idempotency replay failed: secret taskId mismatch.',
            });
          }

          let protectedHash = verificationSnap.exists
            ? verificationSnap.data()?.securityPinHash
            : undefined;
          if (verificationSnap.exists) {
            if (verificationSnap.data()?.taskId !== storedTaskId) {
              return jsonResponse(500, {
                success: false,
                error: 'IDEMPOTENCY_REPLAY_ERROR',
                message: 'Idempotency replay failed: verification secret taskId mismatch.',
              });
            }
          } else {
            // Server-only compatibility for legacy records: accept a prior hash
            // only if it matches the existing private plaintext or legacy private hash.
            protectedHash = secretData.securityPinHash || taskData.securityPinHash;
          }
          const plaintextHash = typeof secretData.securityPin === 'string'
            ? hashSecurityPin(secretData.securityPin)
            : undefined;
          if (typeof protectedHash !== 'string' ||
              (plaintextHash !== protectedHash && secretData.securityPinHash !== protectedHash)) {
            return jsonResponse(500, {
              success: false,
              error: 'IDEMPOTENCY_REPLAY_ERROR',
              message: 'Idempotency replay failed: PIN hash mismatch between task and secret.',
            });
          }

          if (taskData.customerId !== authUser.uid) {
            return jsonResponse(500, {
              success: false,
              error: 'IDEMPOTENCY_REPLAY_ERROR',
              message: 'Idempotency replay failed: task belongs to another customer.',
            });
          }

          if (taskData.referenceCode !== storedReferenceCode) {
            return jsonResponse(500, {
              success: false,
              error: 'IDEMPOTENCY_REPLAY_ERROR',
              message: 'Idempotency replay failed: referenceCode mismatch.',
            });
          }

          const { securityPinHash: _legacyPublicHash, ...safeTaskData } = taskData;
          return jsonResponse(200, {
            success: true,
            replayed: true,
            task: {
              ...safeTaskData,
              createdAt: taskData.createdAt?.toDate?.()?.toISOString?.() || taskData.createdAt,
              updatedAt: taskData.updatedAt?.toDate?.()?.toISOString?.() || taskData.updatedAt,
            },
          });
        } catch (err) {
          console.error('[TasksCreate] Idempotency replay integrity check failed:', err);
          return jsonResponse(500, {
            success: false,
            error: 'IDEMPOTENCY_REPLAY_ERROR',
            message: 'Idempotency replay failed due to an internal error.',
          });
        }
      }
    }

    const shortRef = String(crypto.randomInt(1000, 10000));
    const cityPrefix = cityHub.slice(0, 2).toUpperCase();
    const taskId = `TUMA-${cityPrefix}-${shortRef}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    const referenceCode = `TUMA-${shortRef}`;
    const securityPin = String(crypto.randomInt(1000, 10000));
    const pinHash = hashSecurityPin(securityPin);

    const pickupSpecificAddress =
      pickupRawArea !== canonicalPickupArea
        ? [body.pickup?.specificAddress, pickupRawArea].filter(Boolean).join(' — ')
        : body.pickup?.specificAddress;
    const dropoffSpecificAddress =
      dropoffRawArea !== canonicalDropoffArea
        ? [body.destination?.specificAddress, dropoffRawArea].filter(Boolean).join(' — ')
        : body.destination?.specificAddress;

    const cleanTitle =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim()
        : `${canonicalCategoryTitle} (${canonicalPickupArea} to ${canonicalDropoffArea})`;

    const nowIso = new Date().toISOString();
    const taskDoc = buildCanonicalServerTask({
      taskId,
      referenceCode,
      customerId: authUser.uid,
      customerName:
        typeof body.customerName === 'string' && body.customerName.trim()
          ? body.customerName.trim()
          : authUser.profile?.fullName || 'Valued Customer',
      customerPhone,
      canonicalCategory,
      canonicalCategoryTitle,
      title: cleanTitle,
      description,
      cityHub,
      canonicalPickupArea,
      pickupLandmark,
      pickupNote: body.pickup?.note ? String(body.pickup.note).trim() : undefined,
      pickupSpecificAddress: pickupSpecificAddress ? String(pickupSpecificAddress).trim() : undefined,
      canonicalDropoffArea,
      dropoffLandmark,
      dropoffNote: body.destination?.note ? String(body.destination.note).trim() : undefined,
      dropoffSpecificAddress: dropoffSpecificAddress ? String(dropoffSpecificAddress).trim() : undefined,
      travelDistanceRange,
      preferredTime:
        typeof body.preferredTime === 'string' && body.preferredTime.trim()
          ? body.preferredTime.trim()
          : 'Today, ASAP',
      isScheduled,
      preferredDate:
        isScheduled && typeof body.preferredDate === 'string'
          ? body.preferredDate.trim()
          : undefined,
      urgency,
      authoritativeFare,
      paymentPreference,
      hasItemBudget,
      itemBudgetMWK: validatedItemBudgetMWK,
      itemBudgetNote:
        hasItemBudget && body.itemBudgetNote ? String(body.itemBudgetNote).trim() : undefined,
      cargoWeightKg: body.cargoWeightKg,
      isFragile: body.isFragile === true,
      additionalStopsCount: body.additionalStopsCount,
      nowIso,
    });

    // Get Admin SDK Firestore for genuine transaction with serializable isolation
    const adminDb = await getAdminTransactionDb();

    try {
      const result = await adminDb.runTransaction(async (tx) => {
        let replayed = false;

        if (idempotencyKey) {
          const idempotencyRef = adminDb.collection('taskSubmissionIdempotency').doc(idempotencyKey);
          const idempotencySnap = await tx.get(idempotencyRef);

          if (idempotencySnap.exists) {
            const record = idempotencySnap.data();
            const storedCustomerId = record.customerId;
            const storedPayloadHash = record.payloadHash;
            const storedTaskId = record.taskId;
            const storedReferenceCode = record.referenceCode;

            if (storedCustomerId !== authUser.uid) {
              throw new TaskRepositoryError(
                'IDEMPOTENCY_CUSTOMER_CONFLICT',
                'This idempotency key was used by a different customer account.'
              );
            }

            if (storedPayloadHash !== payloadHash) {
              throw new TaskRepositoryError(
                'IDEMPOTENCY_PAYLOAD_CONFLICT',
                'This idempotency key was used with a different request payload.'
              );
            }

            const taskRef = adminDb.collection('tasks').doc(storedTaskId);
            const taskSnap = await tx.get(taskRef);
            if (!taskSnap.exists) {
              throw new TaskRepositoryError(
                'IDEMPOTENCY_REPLAY_ERROR',
                'Idempotency replay failed: original task document not found.'
              );
            }
            const taskData = taskSnap.data();

            const secretRef = taskRef.collection('secrets').doc('handover');
            const verificationRef = taskRef.collection('secrets').doc('handover_verification');
            const [secretSnap, secretVerificationSnap] = await Promise.all([
              tx.get(secretRef),
              tx.get(verificationRef),
            ]);
            if (!secretSnap.exists) {
              throw new TaskRepositoryError(
                'IDEMPOTENCY_REPLAY_ERROR',
                'Idempotency replay failed: handover secret not found.'
              );
            }
            const secretData = secretSnap.data();

            if (secretData.taskId !== storedTaskId) {
              throw new TaskRepositoryError(
                'IDEMPOTENCY_REPLAY_ERROR',
                'Idempotency replay failed: secret taskId mismatch.'
              );
            }

            let protectedHash = secretVerificationSnap.exists
              ? secretVerificationSnap.data()?.securityPinHash
              : undefined;
            if (secretVerificationSnap.exists) {
              if (secretVerificationSnap.data()?.taskId !== storedTaskId) {
                throw new TaskRepositoryError(
                  'IDEMPOTENCY_REPLAY_ERROR',
                  'Idempotency replay failed: verification secret taskId mismatch.'
                );
              }
            } else {
              protectedHash = secretData.securityPinHash || taskData.securityPinHash;
            }
            const plaintextHash = typeof secretData.securityPin === 'string'
              ? hashSecurityPin(secretData.securityPin)
              : undefined;
            if (typeof protectedHash !== 'string' ||
                (plaintextHash !== protectedHash && secretData.securityPinHash !== protectedHash)) {
              throw new TaskRepositoryError(
                'IDEMPOTENCY_REPLAY_ERROR',
                'Idempotency replay failed: PIN hash mismatch between task and secret.'
              );
            }

            if (taskData.customerId !== authUser.uid) {
              throw new TaskRepositoryError(
                'IDEMPOTENCY_REPLAY_ERROR',
                'Idempotency replay failed: task belongs to another customer.'
              );
            }

            if (taskData.referenceCode !== storedReferenceCode) {
              throw new TaskRepositoryError(
                'IDEMPOTENCY_REPLAY_ERROR',
                'Idempotency replay failed: referenceCode mismatch.'
              );
            }

            replayed = true;
            const { securityPinHash: _legacyPublicHash, ...safeTaskData } = taskData;
            return { replayed, taskData: safeTaskData, taskId: storedTaskId, referenceCode: storedReferenceCode };
          }
        }

        const taskRef = adminDb.collection('tasks').doc(taskId);
        const secretRef = taskRef.collection('secrets').doc('handover');
        const verificationRef = taskRef.collection('secrets').doc('handover_verification');

        // Use create() for create-only semantics — fails if document already exists
        tx.create(taskRef, {
          ...taskDoc,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(secretRef, {
          taskId,
          securityPin,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(verificationRef, {
          taskId,
          securityPinHash: pinHash,
          schemaVersion: 1,
          source: 'server_task_create',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (idempotencyKey) {
          const idempotencyRef = adminDb.collection('taskSubmissionIdempotency').doc(idempotencyKey);
          tx.create(idempotencyRef, {
            customerId: authUser.uid,
            payloadHash,
            taskId,
            referenceCode,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        return { replayed, taskData: taskDoc, taskId, referenceCode };
      });

      return jsonResponse(result.replayed ? 200 : 201, {
        success: true,
        replayed: result.replayed,
        task: {
          ...result.taskData,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      });
    } catch (err) {
      if (err instanceof TaskRepositoryError) {
        const status = err.code === 'IDEMPOTENCY_CUSTOMER_CONFLICT' || err.code === 'IDEMPOTENCY_PAYLOAD_CONFLICT' ? 409 : 500;
        return jsonResponse(status, {
          success: false,
          error: err.code,
          message: err.message,
        });
      }
      // Admin SDK throws on transaction contention (ABORTED) or create() conflicts
      // These are retried internally; if they reach here, it's a genuine failure
      console.error('[TasksCreate] Failed atomic transaction for validated task:', err);
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Could not create task right now. Please try again.',
      });
    }
  };
}

/**
 * Netlify CLI 27 invokes v1 functions with a Lambda event and requires a
 * { statusCode, headers, body } result. Keep the Web Request/Response handler
 * above for focused unit tests and adapt only at the deployed function boundary.
 */
export function createTasksCreateNetlifyHandler(deps) {
  const handleRequest = createTasksCreateHandler(deps);

  return async function handleTasksCreateEvent(event) {
    try {
      // `withNetlifyRequest` already normalized the Lambda event into a `Request`,
      // and this function is deployed as runtime API v2, which requires a web
      // `Response` back. Return the handler's Response untouched in that case —
      // converting it to `{ statusCode, body }` here would trip
      // "Function returned an unsupported value. Accepted types are 'Response'
      // or 'undefined'". The event branch below stays for the v1/unit-test
      // contract asserted by tasksCreateResponseContract.test.ts.
      if (event instanceof Request) {
        return handleRequest(event);
      }

      if (!event || typeof event.httpMethod !== 'string') {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
          body: JSON.stringify({ success: false, message: 'Invalid request.' }),
        };
      }

      const headers = new Headers();
      for (const [name, value] of Object.entries(event.headers || {})) {
        if (value !== undefined && value !== null) headers.set(name, String(value));
      }
      const body = event.body == null
        ? undefined
        : event.isBase64Encoded
          ? Buffer.from(event.body, 'base64')
          : event.body;
      const request = new Request(event.rawUrl || `http://localhost${event.path || '/'}`, {
        method: event.httpMethod,
        headers,
        body: ['GET', 'HEAD'].includes(event.httpMethod.toUpperCase()) ? undefined : body,
      });
      const response = await handleRequest(request);
      return {
        statusCode: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body: await response.text(),
      };
    } catch (err) {
      console.error('[TasksCreate] Failed to construct or serialize function response:', err);
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({
          success: false,
          error: 'internal',
          message: 'Could not create task right now. Please try again.',
        }),
      };
    }
  };
}

const rawHandler = createTasksCreateNetlifyHandler();
// No named `handler` export on purpose: Netlify classifies a function as runtime
// API v2 only when it has a default export and no named `handler`, and v2 is
// what lets it consume the web `Response` this pipeline returns. A named
// `handler` would downgrade it to v1, where Netlify Dev's build step has to
// emit a CommonJS shim — that shim repeatedly failed to resolve, producing
// `ENOENT ... tasks-create.js` on every request. See the response-shape note in
// utils/normalizeRequest.mjs.
export const config = { path: '/api/tasks-create' };
export default withNetlifyRequest(rawHandler);
