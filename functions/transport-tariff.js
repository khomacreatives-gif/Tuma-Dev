const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');

const db = getFirestore();

/**
 * TUMA Transport Tariff Management
 * Handles creation, retrieval, and versioning of transport pricing by city, area, and mode
 */

// ============================================
// TARIFF RETRIEVAL & LOOKUP
// ============================================

/**
 * Get active transport tariff for a given city and transport mode
 * Returns the latest effective tariff matching the criteria
 *
 * @param {string} city - City hub (Lilongwe, Blantyre, etc.)
 * @param {string} transportMode - walking, bicycle, public_transport, boda_boda, motorcycle, car
 * @param {string} area - Optional area/zone filter
 * @returns {Promise<Object>} Active tariff or null if not found
 */
async function getActiveTariff(city, transportMode, area = null) {
  try {
    let query = db.collection('transportTariffs')
      .where('city', '==', city)
      .where('transportMode', '==', transportMode)
      .where('status', '==', 'active');

    if (area) {
      query = query.where('area', '==', area);
    }

    // Sort by effectiveDate descending, take most recent
    query = query.orderBy('effectiveDate', 'desc').limit(1);

    const snapshot = await query.get();
    if (snapshot.empty) {
      console.log(`[Tariff] No active tariff found for ${city}, ${transportMode}, area=${area}`);
      return null;
    }

    const doc = snapshot.docs[0];
    return {
      id: doc.id,
      ...doc.data(),
    };
  } catch (error) {
    console.error('[Tariff Lookup Error]', error);
    throw error;
  }
}

/**
 * Get all active tariffs for a city (for admin dashboard)
 */
async function getTariffsByCity(city) {
  try {
    const snapshot = await db.collection('transportTariffs')
      .where('city', '==', city)
      .where('status', '==', 'active')
      .orderBy('transportMode')
      .orderBy('effectiveDate', 'desc')
      .get();

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
    }));
  } catch (error) {
    console.error('[Tariff List Error]', error);
    throw error;
  }
}

// ============================================
// TARIFF CREATION & UPDATES
// ============================================

/**
 * Cloud Function: Create or update a transport tariff
 * Requires admin authorization
 * Maintains audit trail
 */
exports.createOrUpdateTransportTariff = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    // Authorization check
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }

    const adminSnap = await db.collection('users').doc(uid).get();
    if (
      !adminSnap.exists ||
      !['admin', 'operations_admin', 'super_admin'].includes(adminSnap.get('role')) ||
      adminSnap.get('accountStatus') !== 'active'
    ) {
      throw new HttpsError('permission-denied', 'Admin authorization required.');
    }

    const adminName = adminSnap.get('fullName') || adminSnap.get('email') || 'Admin';

    // Validate input
    const {
      id,
      city,
      area,
      transportMode,
      distanceBands,
      approachJourneyAllowanceMWK,
      additionalStopChargeMWK,
      reason,
    } = request.data;

    if (!city || !transportMode || !distanceBands || !Array.isArray(distanceBands)) {
      throw new HttpsError('invalid-argument', 'City, transport mode, and distance bands are required.');
    }

    if (distanceBands.length === 0) {
      throw new HttpsError('invalid-argument', 'At least one distance band is required.');
    }

    // Validate distance bands
    for (const band of distanceBands) {
      if (typeof band.minKm !== 'number' || typeof band.maxKm !== 'number' || typeof band.oneWayFareMWK !== 'number') {
        throw new HttpsError('invalid-argument', 'Invalid distance band structure.');
      }
      if (band.minKm >= band.maxKm) {
        throw new HttpsError('invalid-argument', 'Invalid distance band: minKm must be less than maxKm.');
      }
      if (band.oneWayFareMWK < 0) {
        throw new HttpsError('invalid-argument', 'Fares must be non-negative.');
      }
    }

    const now = Timestamp.now();
    const tariffData = {
      city: String(city),
      ...(area && { area: String(area) }),
      transportMode: String(transportMode),
      distanceBands: distanceBands.map(b => ({
        minKm: Number(b.minKm),
        maxKm: Number(b.maxKm),
        oneWayFareMWK: Number(b.oneWayFareMWK),
        ...(b.returnFareMWK !== undefined && { returnFareMWK: Number(b.returnFareMWK) }),
      })),
      ...(approachJourneyAllowanceMWK !== undefined && { approachJourneyAllowanceMWK: Number(approachJourneyAllowanceMWK) }),
      ...(additionalStopChargeMWK !== undefined && { additionalStopChargeMWK: Number(additionalStopChargeMWK) }),
      status: 'active',
      version: id ? 2 : 1,  // Increment version on update
      effectiveDate: now,
      adminUpdatedBy: uid,
      adminUpdateName: adminName,
      ...(reason && { reason: String(reason) }),
      updatedAt: now,
    };

    try {
      let tariffId;
      if (id) {
        // Update existing: archive old version, create new
        const oldSnap = await db.collection('transportTariffs').doc(id).get();
        if (!oldSnap.exists) {
          throw new HttpsError('not-found', 'Tariff not found.');
        }

        const oldData = oldSnap.data();
        tariffData.version = (oldData.version || 1) + 1;

        // Create audit entry
        await db.collection('transportTariffs').doc(id).collection('auditLog').add({
          action: 'updated',
          previousValue: oldData,
          newValue: tariffData,
          adminUid: uid,
          adminName,
          timestamp: now,
          reason: reason || 'Admin update',
        });

        // Update tariff
        await db.collection('transportTariffs').doc(id).update(tariffData);
        tariffId = id;
      } else {
        // Create new tariff
        const docRef = await db.collection('transportTariffs').add({
          ...tariffData,
          createdAt: now,
        });
        tariffId = docRef.id;

        // Create initial audit entry
        await db.collection('transportTariffs').doc(tariffId).collection('auditLog').add({
          action: 'created',
          newValue: tariffData,
          adminUid: uid,
          adminName,
          timestamp: now,
          reason: reason || 'Initial creation',
        });
      }

      return {
        success: true,
        tariffId,
        version: tariffData.version,
        message: `Tariff ${id ? 'updated' : 'created'} successfully.`,
      };
    } catch (error) {
      console.error('[Tariff Save Error]', error);
      throw new HttpsError('internal', 'Failed to save tariff.');
    }
  }
);

/**
 * Cloud Function: Get tariff by ID (for admin editing)
 */
exports.getTransportTariff = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    const { tariffId } = request.data;
    if (!tariffId) {
      throw new HttpsError('invalid-argument', 'Tariff ID required.');
    }

    try {
      const doc = await db.collection('transportTariffs').doc(tariffId).get();
      if (!doc.exists) {
        throw new HttpsError('not-found', 'Tariff not found.');
      }

      return {
        id: doc.id,
        ...doc.data(),
      };
    } catch (error) {
      if (error.code === 'not-found') throw error;
      console.error('[Tariff Fetch Error]', error);
      throw new HttpsError('internal', 'Failed to fetch tariff.');
    }
  }
);

/**
 * Cloud Function: Get tariff audit log
 */
exports.getTariffAuditLog = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }

    const adminSnap = await db.collection('users').doc(uid).get();
    if (
      !adminSnap.exists ||
      !['admin', 'operations_admin', 'super_admin'].includes(adminSnap.get('role'))
    ) {
      throw new HttpsError('permission-denied', 'Admin authorization required.');
    }

    const { tariffId } = request.data;
    if (!tariffId) {
      throw new HttpsError('invalid-argument', 'Tariff ID required.');
    }

    try {
      const auditSnap = await db
        .collection('transportTariffs')
        .doc(tariffId)
        .collection('auditLog')
        .orderBy('timestamp', 'desc')
        .get();

      return {
        tariffId,
        auditLog: auditSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
        })),
      };
    } catch (error) {
      console.error('[Audit Log Error]', error);
      throw new HttpsError('internal', 'Failed to fetch audit log.');
    }
  }
);

module.exports = {
  getActiveTariff,
  getTariffsByCity,
};
