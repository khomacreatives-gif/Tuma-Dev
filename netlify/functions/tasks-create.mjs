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
 */
import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import paymentPricing from '../../functions/payment-pricing.js';
import pilotAvailability from '../../functions/pilot-availability.js';
import {
  ServerAuthError,
  verifyFirebaseToken,
  getAdminDb,
  jsonResponse,
} from './utils/serverAuth.mjs';

const { calculateAuthoritativeServiceFare } = paymentPricing;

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

export function createTasksCreateHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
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
      });
    } catch (pricingErr) {
      return jsonResponse(400, {
        success: false,
        error: 'PRICING_ERROR',
        message: pricingErr instanceof Error ? pricingErr.message : 'Unable to calculate authoritative task pricing.',
      });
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
      pinHash,
      nowIso,
    });

    try {
      const taskRef = db.collection('tasks').doc(taskId);
      const secretRef = taskRef.collection('secrets').doc('handover');
      const batch = db.batch();

      batch.set(taskRef, {
        ...taskDoc,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      batch.set(secretRef, {
        taskId,
        securityPin,
        securityPinHash: pinHash,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();

      return jsonResponse(201, {
        success: true,
        task: {
          ...taskDoc,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      });
    } catch (err) {
      console.error('[TasksCreate] Failed atomic batch write for validated task:', err);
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

export const handler = createTasksCreateNetlifyHandler();
export const config = { path: '/api/tasks-create' };
export default handler;
