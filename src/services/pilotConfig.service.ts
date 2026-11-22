import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  PilotRegistry,
  createBootstrapOpenPilotSettings,
  normalizePilotConfiguration,
  parseStrictPilotConfiguration,
  validatePilotConfigurationUpdate,
} from '../data/demoPilotRegistry';
import type { PilotLaunchSettings } from '../types';

const PILOT_CONFIG_COLLECTION = 'pilotConfigurations';
const PILOT_CONFIG_DOC_ID = 'current';
const DEFAULT_FETCH_TIMEOUT_MS = 8000;

function readDocWithTimeout<T>(promise: Promise<T>, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Central pilot configuration request timed out.'));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Central Server-Controlled Pilot Availability Service
 *
 * Canonical Firestore location: `/pilotConfigurations/current`
 * - Readable by all visitors/customers so clean browsers immediately reflect live Ops configuration.
 * - Fails closed (`paused` / unavailable) whenever missing, malformed, timed out, or unreadable.
 * - Writable strictly by active TUMA administrators (`admin`, `operations_admin`, `super_admin`),
 *   enforced by both Firestore Security Rules and `/api/pilot-config`.
 */
export class PilotConfigService {
  /**
   * Fetches the authoritative central pilot configuration from Firestore.
   * Fails closed on missing doc, malformed data, permission/network errors, or timeouts.
   */
  public static async fetchCurrent(timeoutMs = DEFAULT_FETCH_TIMEOUT_MS): Promise<PilotLaunchSettings> {
    try {
      const ref = doc(db, PILOT_CONFIG_COLLECTION, PILOT_CONFIG_DOC_ID);
      const snap = await readDocWithTimeout(getDoc(ref), timeoutMs);
      if (!snap.exists()) {
        return PilotRegistry.setConfigUnavailable(
          'missing',
          'Central TUMA pilot configuration is not initialized. Customer ordering is currently paused.',
          'PILOT_CONFIG_MISSING'
        );
      }
      const parsed = parseStrictPilotConfiguration(snap.data());
      if (!parsed.valid) {
        return PilotRegistry.setConfigUnavailable(
          'malformed',
          parsed.errorMessage,
          parsed.errorCode
        );
      }
      return PilotRegistry.setCentralSettings(parsed.config, true);
    } catch (error) {
      console.warn('[PilotConfigService] Could not fetch central pilot configuration:', error);
      return PilotRegistry.setConfigUnavailable(
        'error',
        'Unable to verify TUMA service availability right now. Ordering is temporarily paused.',
        'PILOT_CONFIG_UNAVAILABLE'
      );
    }
  }

  /**
   * Subscribes in real time to `/pilotConfigurations/current` and syncs PilotRegistry fail-closed.
   */
  public static subscribe(
    onUpdate?: (settings: PilotLaunchSettings) => void,
    onError?: (error: Error) => void
  ): () => void {
    const ref = doc(db, PILOT_CONFIG_COLLECTION, PILOT_CONFIG_DOC_ID);
    return onSnapshot(
      ref,
      (snap) => {
        let settings: PilotLaunchSettings;
        if (!snap.exists()) {
          settings = PilotRegistry.setConfigUnavailable(
            'missing',
            'Central TUMA pilot configuration is not initialized. Customer ordering is currently paused.',
            'PILOT_CONFIG_MISSING'
          );
        } else {
          const parsed = parseStrictPilotConfiguration(snap.data());
          settings = parsed.valid
            ? PilotRegistry.setCentralSettings(parsed.config, true)
            : PilotRegistry.setConfigUnavailable(
                'malformed',
                parsed.errorMessage,
                parsed.errorCode
              );
        }
        onUpdate?.(settings);
      },
      (err) => {
        console.warn('[PilotConfigService] Pilot configuration subscription error:', err);
        PilotRegistry.setConfigUnavailable(
          'error',
          'Unable to verify TUMA service availability right now. Ordering is temporarily paused.',
          'PILOT_CONFIG_UNAVAILABLE'
        );
        onError?.(err);
      }
    );
  }

  /**
   * Persists administrator-approved pilot configuration changes centrally to Firestore.
   * Strictly validates cities, areas, hours, and categories before writing.
   */
  public static async saveSettings(
    draft: PilotLaunchSettings,
    actorUid?: string
  ): Promise<PilotLaunchSettings> {
    const check = validatePilotConfigurationUpdate(draft);
    if (!check.valid) {
      throw new Error(check.message);
    }

    const uid = actorUid || auth.currentUser?.uid;
    if (!uid || uid.startsWith('demo-')) {
      throw new Error('An active Firebase administrator session is required to modify central pilot settings.');
    }

    const nowIso = new Date().toISOString();
    const normalized = normalizePilotConfiguration({
      ...check.normalized,
      lastSaved: `Updated centrally (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
      updatedAt: nowIso,
      updatedByUid: uid,
    });

    const ref = doc(db, PILOT_CONFIG_COLLECTION, PILOT_CONFIG_DOC_ID);
    await setDoc(ref, {
      status: normalized.status,
      cityHub: normalized.cityHub,
      activeCities: normalized.activeCities,
      activeAreasByCity: normalized.activeAreasByCity,
      activeServiceAreas: normalized.activeServiceAreas,
      serviceHours: normalized.serviceHours,
      availableCategoryIds: normalized.availableCategoryIds,
      availableCategories: normalized.availableCategories,
      capacity: normalized.capacity,
      lastSaved: normalized.lastSaved,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });

    PilotRegistry.setCentralSettings(normalized, true);
    return normalized;
  }

  /**
   * Explicitly initializes/resets central configuration to the approved open 4-city, 7-category pilot template.
   * Callable strictly by an authenticated Operations administrator.
   */
  public static async resetToDefaults(actorUid?: string): Promise<PilotLaunchSettings> {
    const bootstrapOpen = createBootstrapOpenPilotSettings();
    return this.saveSettings(bootstrapOpen, actorUid);
  }
}
