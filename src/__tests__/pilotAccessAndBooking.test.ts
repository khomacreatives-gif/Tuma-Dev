import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
const require = createRequire(import.meta.url);
const backendPilot = require('../../functions/pilot-availability.js');
import {
  APPROVED_CATEGORY_IDS,
  APPROVED_PILOT_CITIES,
  BOOTSTRAP_OPEN_PILOT_SETTINGS,
  DEFAULT_PILOT_SETTINGS,
  PILOT_CITY_AREAS,
  PilotRegistry,
  isValidMalawiPhone,
  normalizePilotConfiguration,
  parseStrictPilotConfiguration,
  resolveCanonicalAreaForCity,
  validateScheduledTiming,
} from '../data/demoPilotRegistry';
import { createPilotConfigHandler } from '../../netlify/functions/pilot-config.mjs';
import { createTasksCreateHandler } from '../../netlify/functions/tasks-create.mjs';
import { ServerAuthError } from '../../netlify/functions/utils/serverAuth.mjs';

interface StoreDoc {
  [key: string]: unknown;
}

function createMemoryDb(
  initialDocs: Record<string, Record<string, StoreDoc>> = {},
  options: { failBatchCommit?: boolean } = {}
) {
  const collections = new Map<string, Map<string, StoreDoc>>();
  const subCollectionsByDoc = new Map<string, Map<string, Map<string, StoreDoc>>>();

  for (const [colName, docs] of Object.entries(initialDocs)) {
    const map = new Map<string, StoreDoc>();
    for (const [id, data] of Object.entries(docs)) {
      map.set(id, { ...data });
    }
    collections.set(colName, map);
  }

  const getCol = (name: string) => {
    let map = collections.get(name);
    if (!map) {
      map = new Map<string, StoreDoc>();
      collections.set(name, map);
    }
    return map;
  };

  const getSubCol = (parentCol: string, parentId: string, subName: string) => {
    const key = `${parentCol}/${parentId}`;
    let parentSubs = subCollectionsByDoc.get(key);
    if (!parentSubs) {
      parentSubs = new Map();
      subCollectionsByDoc.set(key, parentSubs);
    }
    let subMap = parentSubs.get(subName);
    if (!subMap) {
      subMap = new Map<string, StoreDoc>();
      parentSubs.set(subName, subMap);
    }
    return subMap;
  };

  const makeDocRef = (colName: string, docId: string) => {
    const docRef = {
      __col: colName,
      __id: docId,
      get: async () => {
        const data = getCol(colName).get(docId);
        return {
          exists: Boolean(data),
          data: () => (data ? { ...data } : undefined),
          get: (field: string) => (data ? data[field] : undefined),
        };
      },
      set: async (payload: StoreDoc) => {
        getCol(colName).set(docId, { ...payload });
      },
      collection: (subName: string) => ({
        doc: (subDocId: string) => ({
          __subCol: [colName, docId, subName] as const,
          __id: subDocId,
          get: async () => {
            const data = getSubCol(colName, docId, subName).get(subDocId);
            return {
              exists: Boolean(data),
              data: () => (data ? { ...data } : undefined),
            };
          },
          set: async (payload: StoreDoc) => {
            getSubCol(colName, docId, subName).set(subDocId, { ...payload });
          },
        }),
      }),
    };
    return docRef;
  };

  return {
    collections,
    subCollectionsByDoc,
    collection: (name: string) => ({
      doc: (id: string) => makeDocRef(name, id),
    }),
    batch: () => {
      const ops: Array<() => void> = [];
      return {
        set: (ref: any, payload: StoreDoc) => {
          ops.push(() => {
            if (ref.__subCol) {
              const [pCol, pId, sName] = ref.__subCol;
              getSubCol(pCol, pId, sName).set(ref.__id, { ...payload });
            } else {
              getCol(ref.__col).set(ref.__id, { ...payload });
            }
          });
        },
        commit: async () => {
          if (options.failBatchCommit) {
            throw new Error('Simulated batch commit failure.');
          }
          for (const op of ops) {
            op();
          }
        },
      };
    },
    runTransaction: async (fn: (tx: any) => Promise<any>) => {
      const tx = {
        get: async (ref: any) => ref.get(),
        set: (ref: any, payload: StoreDoc) => getCol(ref.__col).set(ref.__id, { ...payload }),
        update: (ref: any, payload: StoreDoc) => {
          const existing = getCol(ref.__col).get(ref.__id) || {};
          getCol(ref.__col).set(ref.__id, { ...existing, ...payload });
        },
      };
      return fn(tx);
    },
  };
}

describe('TUMA Stage 7B.1 Remediation: Fail-Closed Pilot Config & Secure Task Creation', () => {
  afterEach(() => {
    PilotRegistry.resetToDefaults();
    vi.restoreAllMocks();
  });

  it('maintains exact 1:1 parity between frontend registry and backend pilot specification', () => {
    expect([...APPROVED_PILOT_CITIES]).toEqual([...backendPilot.APPROVED_PILOT_CITIES]);
    expect(APPROVED_PILOT_CITIES).toEqual(['Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu']);

    expect(PILOT_CITY_AREAS.Lilongwe).toEqual([
      'Lilongwe Town / City Centre',
      'Area 3',
      'Area 9',
      'Area 10',
      'Area 18',
      'Area 25',
      'Area 43',
      'Area 47',
      'Old Town',
      'Kanengo',
    ]);
    expect(PILOT_CITY_AREAS.Lilongwe).not.toContain('Area 15');
    expect(PILOT_CITY_AREAS.Lilongwe).not.toContain('Area 17');

    for (const city of APPROVED_PILOT_CITIES) {
      expect(PILOT_CITY_AREAS[city]).toEqual([...backendPilot.PILOT_CITY_AREAS[city]]);
    }
    expect(PILOT_CITY_AREAS.Blantyre).toHaveLength(7);
    expect(PILOT_CITY_AREAS.Zomba).toHaveLength(4);
    expect(PILOT_CITY_AREAS.Mzuzu).toHaveLength(3);

    expect([...APPROVED_CATEGORY_IDS]).toEqual([...backendPilot.APPROVED_CATEGORY_IDS]);
    expect(APPROVED_CATEGORY_IDS).toHaveLength(7);
  });

  it('fails closed when unloaded/missing, clears legacy localStorage, and opens only when central server config is loaded', () => {
    const store = new Map<string, string>([
      ['tuma_demo_pilot_settings_v13d', JSON.stringify({ status: 'open' })],
    ]);
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => store.set(key, val),
        removeItem: (key: string) => store.delete(key),
      },
    });

    const initialSettings = PilotRegistry.getSettings();
    expect(initialSettings.status).toBe('paused');
    expect(DEFAULT_PILOT_SETTINGS.status).toBe('paused');
    expect(PilotRegistry.getStatusMeta().state).toBe('unloaded');
    expect(store.has('tuma_demo_pilot_settings_v13d')).toBe(false);

    const blockedBeforeLoad = PilotRegistry.evaluateRequest({
      city: 'Blantyre',
      pickupArea: 'Limbe Commercial District',
      dropoffArea: 'Central Business District (CBD)',
      category: 'grocery_market',
    });
    expect(blockedBeforeLoad.allowed).toBe(false);

    PilotRegistry.setCentralSettings(BOOTSTRAP_OPEN_PILOT_SETTINGS, true);
    expect(PilotRegistry.getStatusMeta().state).toBe('loaded');

    const refDate = new Date(2026, 10, 21, 9, 30, 0);
    for (const category of APPROVED_CATEGORY_IDS) {
      const check = PilotRegistry.evaluateRequest({
        city: 'Blantyre',
        pickupArea: 'Limbe Commercial District',
        dropoffArea: 'Central Business District (CBD)',
        category,
        referenceDate: refDate,
      });
      expect(check.allowed).toBe(true);
    }
  });

  it('rejects unsupported cities, unapproved Lilongwe areas, substring spoofing, and malformed central configs', () => {
    PilotRegistry.setCentralSettings(BOOTSTRAP_OPEN_PILOT_SETTINGS, true);

    expect(resolveCanonicalAreaForCity('Lilongwe', 'Area 47 Sector 3')).toBe('Area 47');
    expect(resolveCanonicalAreaForCity('Lilongwe', 'City Centre')).toBe('Lilongwe Town / City Centre');
    expect(resolveCanonicalAreaForCity('Lilongwe', 'Area 1')).toBeNull();
    expect(resolveCanonicalAreaForCity('Lilongwe', 'Area 4')).toBeNull();
    expect(resolveCanonicalAreaForCity('Lilongwe', 'Area 15')).toBeNull();
    expect(resolveCanonicalAreaForCity('Lilongwe', 'Area 17')).toBeNull();
    expect(resolveCanonicalAreaForCity('Lilongwe', 'UNIMA / Chancellor College')).toBeNull();

    const otherCity = PilotRegistry.evaluateRequest({
      city: 'Other',
      pickupArea: 'Area 47',
      dropoffArea: 'Old Town',
      category: 'grocery_market',
    });
    expect(otherCity.allowed).toBe(false);
    expect(otherCity.errorCode).toBe('UNSUPPORTED_CITY');

    const removedArea = PilotRegistry.evaluateRequest({
      city: 'Lilongwe',
      pickupArea: 'Area 15',
      dropoffArea: 'Area 47',
      category: 'pickup_delivery',
    });
    expect(removedArea.allowed).toBe(false);
    expect(removedArea.errorCode).toBe('UNAPPROVED_PICKUP_AREA');

    const spoofedArea = PilotRegistry.evaluateRequest({
      city: 'Lilongwe',
      pickupArea: 'Area 1',
      dropoffArea: 'Old Town',
      category: 'pickup_delivery',
    });
    expect(spoofedArea.allowed).toBe(false);
    expect(spoofedArea.errorCode).toBe('UNAPPROVED_PICKUP_AREA');

    const malformed = parseStrictPilotConfiguration({
      ...BOOTSTRAP_OPEN_PILOT_SETTINGS,
      status: 'corrupted_status',
    });
    expect(malformed.valid).toBe(false);
    if (!malformed.valid) {
      expect(malformed.errorCode).toBe('PILOT_CONFIG_MALFORMED');
      expect(malformed.config.status).toBe('paused');
    }

    PilotRegistry.setCentralSettings({ ...BOOTSTRAP_OPEN_PILOT_SETTINGS, activeCities: ['Salima'] }, true);
    expect(PilotRegistry.getStatusMeta().state).toBe('malformed');
    expect(PilotRegistry.getSettings().status).toBe('paused');
  });

  it('never auto-opens disabled cities, areas, or categories when status is set to open', () => {
    const partialConfig = normalizePilotConfiguration({
      status: 'open',
      cityHub: 'Lilongwe',
      activeCities: ['Lilongwe'],
      activeAreasByCity: {
        Lilongwe: ['Area 47', 'Old Town'],
        Blantyre: [],
        Zomba: [],
        Mzuzu: [],
      },
      availableCategoryIds: ['pickup_delivery', 'document_courier'],
      serviceHours: ['morning', 'afternoon'],
      capacity: 'normal',
    });

    expect(partialConfig.activeCities).toEqual(['Lilongwe']);
    expect(partialConfig.activeAreasByCity.Lilongwe).toEqual(['Area 47', 'Old Town']);
    expect(partialConfig.activeAreasByCity.Blantyre).toEqual([]);
    expect(partialConfig.availableCategoryIds).toEqual(['pickup_delivery', 'document_courier']);

    PilotRegistry.setCentralSettings(partialConfig, true);

    const disabledCity = PilotRegistry.evaluateRequest({
      city: 'Mzuzu',
      pickupArea: 'Katoto & Mzuzu CBD',
      dropoffArea: 'Zolozolo & Luwinga Campus',
      category: 'pickup_delivery',
    });
    expect(disabledCity.allowed).toBe(false);
    expect(disabledCity.errorCode).toBe('CITY_DISABLED');

    const disabledArea = PilotRegistry.evaluateRequest({
      city: 'Lilongwe',
      pickupArea: 'Kanengo',
      dropoffArea: 'Area 47',
      category: 'pickup_delivery',
    });
    expect(disabledArea.allowed).toBe(false);
    expect(disabledArea.errorCode).toBe('PICKUP_AREA_DISABLED');

    const disabledCategory = PilotRegistry.evaluateRequest({
      city: 'Lilongwe',
      pickupArea: 'Area 47',
      dropoffArea: 'Old Town',
      category: 'queue_standing',
    });
    expect(disabledCategory.allowed).toBe(false);
    expect(disabledCategory.errorCode).toBe('CATEGORY_DISABLED');
  });

  it('enforces Malawi +265 phone format and scheduled date/time constraints', () => {
    expect(isValidMalawiPhone('+265 999 123 456')).toBe(true);
    expect(isValidMalawiPhone('0888123456')).toBe(true);
    expect(isValidMalawiPhone('+265 212 345 678')).toBe(true);
    expect(isValidMalawiPhone('01 755 123')).toBe(true);

    expect(isValidMalawiPhone('')).toBe(false);
    expect(isValidMalawiPhone('999123456')).toBe(false);
    expect(isValidMalawiPhone('+44 7700 900077')).toBe(false);
    expect(isValidMalawiPhone('+265 711 123 456')).toBe(false);

    const now = new Date(2026, 10, 21, 11, 0, 0);
    expect(
      validateScheduledTiming({
        isScheduled: true,
        preferredDate: '2026-11-20',
        preferredTime: '10:00',
        serviceHours: ['morning', 'afternoon'],
        referenceDate: now,
      })
    ).toMatchObject({ valid: false, errorCode: 'PAST_SCHEDULE_DATE' });

    expect(
      validateScheduledTiming({
        isScheduled: true,
        preferredDate: '2026-02-30',
        preferredTime: '10:00',
        serviceHours: ['morning', 'afternoon'],
        referenceDate: now,
      })
    ).toMatchObject({ valid: false, errorCode: 'INVALID_SCHEDULE_DATE' });

    expect(
      validateScheduledTiming({
        isScheduled: true,
        preferredDate: '2026-11-22',
        preferredTime: 'As soon as possible',
        serviceHours: ['morning', 'afternoon'],
        referenceDate: now,
      })
    ).toMatchObject({ valid: false, errorCode: 'MISSING_SCHEDULE_TIME' });

    expect(
      validateScheduledTiming({
        isScheduled: true,
        preferredDate: '2026-11-21',
        preferredTime: '09:00',
        serviceHours: ['morning', 'afternoon'],
        referenceDate: now,
      })
    ).toMatchObject({ valid: false, errorCode: 'PAST_SCHEDULE_TIME' });

    expect(
      validateScheduledTiming({
        isScheduled: true,
        preferredDate: '2026-11-22',
        preferredTime: '21:30',
        serviceHours: ['morning', 'afternoon'],
        referenceDate: now,
      })
    ).toMatchObject({ valid: false, errorCode: 'OUTSIDE_SERVICE_HOURS' });

    expect(
      validateScheduledTiming({
        isScheduled: true,
        preferredDate: '2026-11-22',
        preferredTime: '14:30',
        serviceHours: ['morning', 'afternoon'],
        referenceDate: now,
      }).valid
    ).toBe(true);
  });

  it('enforces admin-only central config writes and fails closed on GET /api/pilot-config when missing or malformed', async () => {
    const db = createMemoryDb();

    const unauthHandler = createPilotConfigHandler({
      getDb: () => db as never,
      verifyToken: async () => {
        throw new ServerAuthError(401, 'unauthenticated', 'Missing authorization token.');
      },
    });

    const missingGetRes = await unauthHandler(new Request('https://tuma.test/api/pilot-config', { method: 'GET' }));
    expect(missingGetRes.status).toBe(200);
    const missingGetBody = await missingGetRes.json();
    expect(missingGetBody.initialized).toBe(false);
    expect(missingGetBody.source).toBe('missing');
    expect(missingGetBody.config.status).toBe('paused');
    expect(missingGetBody.config.activeCities).toEqual([]);

    const unauthRes = await unauthHandler(
      new Request('https://tuma.test/api/pilot-config', {
        method: 'PUT',
        body: JSON.stringify(backendPilot.BOOTSTRAP_OPEN_PILOT_CONFIGURATION),
      })
    );
    expect(unauthRes.status).toBe(401);

    const customerHandler = createPilotConfigHandler({
      getDb: () => db as never,
      verifyToken: async () => {
        throw new ServerAuthError(403, 'permission-denied', 'Administrator role required.');
      },
    });
    const customerRes = await customerHandler(
      new Request('https://tuma.test/api/pilot-config', {
        method: 'PUT',
        body: JSON.stringify(backendPilot.BOOTSTRAP_OPEN_PILOT_CONFIGURATION),
      })
    );
    expect(customerRes.status).toBe(403);

    const adminHandler = createPilotConfigHandler({
      getDb: () => db as never,
      verifyToken: async () =>
        ({
          uid: 'admin-ops-1',
          email: 'ops@tuma.mw',
          emailVerified: true,
          profile: { role: 'operations_admin', accountStatus: 'active' },
        }) as never,
    });

    const invalidAreaRes = await adminHandler(
      new Request('https://tuma.test/api/pilot-config', {
        method: 'PUT',
        body: JSON.stringify({
          ...backendPilot.BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
          activeAreasByCity: {
            ...backendPilot.BOOTSTRAP_OPEN_PILOT_CONFIGURATION.activeAreasByCity,
            Lilongwe: ['Area 15'],
          },
        }),
      })
    );
    expect(invalidAreaRes.status).toBe(400);

    const validSaveRes = await adminHandler(
      new Request('https://tuma.test/api/pilot-config', {
        method: 'PUT',
        body: JSON.stringify({
          status: 'open',
          cityHub: 'Lilongwe',
          activeCities: ['Lilongwe', 'Blantyre'],
          activeAreasByCity: {
            Lilongwe: ['Area 47', 'Old Town'],
            Blantyre: ['Central Business District (CBD)'],
            Zomba: [],
            Mzuzu: [],
          },
          availableCategoryIds: ['grocery_market', 'pickup_delivery'],
          serviceHours: ['morning', 'afternoon'],
          capacity: 'normal',
        }),
      })
    );
    expect(validSaveRes.status).toBe(200);
    const savedBody = await validSaveRes.json();
    expect(savedBody.success).toBe(true);
    expect(savedBody.config.activeCities).toEqual(['Lilongwe', 'Blantyre']);
    expect(savedBody.config.updatedByUid).toBe('admin-ops-1');

    const getRes = await unauthHandler(new Request('https://tuma.test/api/pilot-config', { method: 'GET' }));
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.initialized).toBe(true);
    expect(getBody.source).toBe('firestore');
    expect(getBody.config.activeAreasByCity.Zomba).toEqual([]);
  });

  it('fails closed on /api/tasks-create when pilot config is missing/malformed and enforces authoritative fare, PIN isolation, and atomic batch commit', async () => {
    const emptyDb = createMemoryDb();
    const missingCfgHandler = createTasksCreateHandler({
      getDb: () => emptyDb as never,
      verifyToken: async () =>
        ({
          uid: 'customer-uid-1',
          email: 'cust@example.mw',
          emailVerified: true,
          profile: { role: 'customer', accountStatus: 'active', fullName: 'Chisomo Banda' },
        }) as never,
    });

    const missingCfgRes = await missingCfgHandler(
      new Request('https://tuma.test/api/tasks-create', {
        method: 'POST',
        body: JSON.stringify({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid basket',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
        }),
      })
    );
    expect(missingCfgRes.status).toBe(503);
    expect((await missingCfgRes.json()).error).toBe('PILOT_CONFIG_MISSING');

    const db = createMemoryDb({
      pilotConfigurations: {
        current: {
          status: 'open',
          cityHub: 'Lilongwe',
          activeCities: ['Lilongwe', 'Blantyre'],
          activeAreasByCity: {
            Lilongwe: ['Area 47', 'Old Town', 'Lilongwe Town / City Centre'],
            Blantyre: ['Central Business District (CBD)'],
            Zomba: [],
            Mzuzu: [],
          },
          availableCategoryIds: ['grocery_market', 'pickup_delivery'],
          serviceHours: ['morning', 'afternoon'],
          capacity: 'normal',
        },
      },
    });

    const handler = createTasksCreateHandler({
      getDb: () => db as never,
      verifyToken: async () =>
        ({
          uid: 'customer-uid-1',
          email: 'cust@example.mw',
          emailVerified: true,
          profile: { role: 'customer', accountStatus: 'active', fullName: 'Chisomo Banda' },
        }) as never,
    });

    const mismatchRes = await handler(
      new Request('https://tuma.test/api/tasks-create', {
        method: 'POST',
        body: JSON.stringify({
          customerId: 'different-customer-uid',
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid basket',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
        }),
      })
    );
    expect(mismatchRes.status).toBe(403);

    const missingDescRes = await handler(
      new Request('https://tuma.test/api/tasks-create', {
        method: 'POST',
        body: JSON.stringify({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: '   ',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
        }),
      })
    );
    expect(missingDescRes.status).toBe(400);
    expect((await missingDescRes.json()).error).toBe('INVALID_DESCRIPTION');

    const prepaidViolationRes = await handler(
      new Request('https://tuma.test/api/tasks-create', {
        method: 'POST',
        body: JSON.stringify({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid groceries',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
          hasItemBudget: true,
          itemBudgetMWK: 20000,
        }),
      })
    );
    expect(prepaidViolationRes.status).toBe(400);
    expect((await prepaidViolationRes.json()).error).toBe('PREPAID_ONLY_CATEGORY');

    const badAreaRes = await handler(
      new Request('https://tuma.test/api/tasks-create', {
        method: 'POST',
        body: JSON.stringify({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid groceries',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 15', landmark: 'Corner Shop' },
          destination: { area: 'Old Town', landmark: 'Main Post Office' },
        }),
      })
    );
    expect(badAreaRes.status).toBe(400);
    expect((await badAreaRes.json()).error).toBe('UNAPPROVED_PICKUP_AREA');

    const badPhoneRes = await handler(
      new Request('https://tuma.test/api/tasks-create', {
        method: 'POST',
        body: JSON.stringify({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid groceries',
          customerPhone: '1234',
          pickup: { area: 'Area 47', landmark: 'Sana' },
          destination: { area: 'Old Town', landmark: 'Post Office' },
        }),
      })
    );
    expect(badPhoneRes.status).toBe(400);
    expect((await badPhoneRes.json()).error).toBe('INVALID_PHONE');

    const okRes = await handler(
      new Request('https://tuma.test/api/tasks-create', {
        method: 'POST',
        body: JSON.stringify({
          cityHub: 'Lilongwe',
          category: 'pickup_delivery',
          description: 'Collect sealed parcel and deliver',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47 Sector 3', landmark: 'Near Gate 2' },
          destination: { area: 'City Centre', landmark: 'Civic Offices' },
          travelDistanceRange: 'short_trip',
          urgency: 'express',
          estimatedFareMWK: 100, // Client tampering must be ignored!
          securityPin: '0000', // Client PIN must be ignored!
          preferredTime: '14:00',
          preferredDate: '2099-11-22',
          isScheduled: true,
        }),
      })
    );
    expect(okRes.status).toBe(201);
    const okJson = await okRes.json();
    expect(okJson.success).toBe(true);
    expect(okJson.task.pickup.area).toBe('Area 47');
    expect(okJson.task.pickup.specificAddress).toContain('Area 47 Sector 3');
    expect(okJson.task.destination.area).toBe('Lilongwe Town / City Centre');
    expect(okJson.task.estimatedFareMWK).toBe(10000); // 5000 base + 2500 short_trip + 2500 express
    expect(okJson.task.fareBreakdown.serviceFeeTotal).toBe(10000);
    expect(okJson.task.timeline).toHaveLength(6);
    expect(okJson.task.securityPin).toBeUndefined();
    expect(typeof okJson.task.securityPinHash).toBe('string');

    const storedTask = db.collections.get('tasks')?.get(okJson.task.id);
    expect(storedTask).toBeTruthy();
    expect(storedTask?.securityPin).toBeUndefined();

    const storedSecret = db.subCollectionsByDoc
      .get(`tasks/${okJson.task.id}`)
      ?.get('secrets')
      ?.get('handover');
    expect(storedSecret).toBeTruthy();
    expect(String(storedSecret?.securityPin)).toMatch(/^[0-9]{4}$/);
    expect(storedSecret?.securityPinHash).toBe(okJson.task.securityPinHash);

    // Atomic batch rollback leaves zero partial docs when commit fails
    const failingBatchDb = createMemoryDb(
      {
        pilotConfigurations: {
          current: backendPilot.BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
        },
      },
      { failBatchCommit: true }
    );
    const failingBatchHandler = createTasksCreateHandler({
      getDb: () => failingBatchDb as never,
      verifyToken: async () =>
        ({
          uid: 'customer-uid-1',
          email: 'cust@example.mw',
          emailVerified: true,
          profile: { role: 'customer', accountStatus: 'active', fullName: 'Chisomo Banda' },
        }) as never,
    });
    const batchErrRes = await failingBatchHandler(
      new Request('https://tuma.test/api/tasks-create', {
        method: 'POST',
        body: JSON.stringify({
          cityHub: 'Lilongwe',
          category: 'pickup_delivery',
          description: 'Collect sealed parcel',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
        }),
      })
    );
    expect(batchErrRes.status).toBe(500);
    expect(failingBatchDb.collections.get('tasks')?.size ?? 0).toBe(0);
    expect(failingBatchDb.subCollectionsByDoc.size).toBe(0);
  });
});
