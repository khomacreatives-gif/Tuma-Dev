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

const TEST_IDEMPOTENCY_KEY = '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab317';

function taskCreateRequest(body: unknown, key = TEST_IDEMPOTENCY_KEY): Request {
  return new Request('https://tuma.test/api/tasks-create', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify(body),
  });
}

interface StoreDoc {
  [key: string]: unknown;
}

function createMemoryDb(
  initialDocs: Record<string, Record<string, StoreDoc>> = {},
  options: { failBatchCommit?: boolean; failTransaction?: boolean } = {}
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
      const pendingWrites: Array<() => void> = [];
      const tx = {
        get: async (ref: any) => ref.get(),
        set: (ref: any, payload: StoreDoc) => {
          if (ref.__subCol) {
            const [pCol, pId, sName] = ref.__subCol;
            pendingWrites.push(() => getSubCol(pCol, pId, sName).set(ref.__id, { ...payload }));
          } else {
            pendingWrites.push(() => getCol(ref.__col).set(ref.__id, { ...payload }));
          }
        },
create: (ref: any, payload: StoreDoc) => {
      if (ref.__subCol) {
        const [pCol, pId, sName] = ref.__subCol;
        pendingWrites.push(() => {
          const subMap = getSubCol(pCol, pId, sName);
          if (subMap.has(ref.__id)) throw new Error(`Subdocument already exists: ${pCol}/${pId}/${sName}/${ref.__id}`);
          subMap.set(ref.__id, { ...payload });
        });
      } else {
        const col = getCol(ref.__col);
        pendingWrites.push(() => {
          if (col.has(ref.__id)) throw new Error(`Document already exists: ${ref.__col}/${ref.__id}`);
          col.set(ref.__id, { ...payload });
        });
      }
    },
        update: (ref: any, payload: StoreDoc) => {
          const existing = getCol(ref.__col).get(ref.__id) || {};
          pendingWrites.push(() => getCol(ref.__col).set(ref.__id, { ...existing, ...payload }));
        },
      };
      const result = await fn(tx);
      if (options.failTransaction) throw new Error('Simulated transaction commit failure.');
      for (const write of pendingWrites) write();
      return result;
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
        // 2026-11-23 is a Monday (2026-11-22 is a closed Sunday).
        preferredDate: '2026-11-23',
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
        preferredDate: '2026-11-23',
        preferredTime: '21:30',
        serviceHours: ['morning', 'afternoon'],
        referenceDate: now,
      })
    ).toMatchObject({ valid: false, errorCode: 'OUTSIDE_SERVICE_HOURS' });

    // 2026-11-23 is a Monday. A Sunday would now be rejected by the operating-
    // days gate before the service-hours check is reached, which would make
    // this assertion pass for the wrong reason.
    expect(
      validateScheduledTiming({
        isScheduled: true,
        preferredDate: '2026-11-23',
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
      taskCreateRequest({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid basket',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
      }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab317')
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
      getAdminTransactionDb: () => db as never,
      verifyToken: async () =>
        ({
          uid: 'customer-uid-1',
          email: 'cust@example.mw',
          emailVerified: true,
          profile: { role: 'customer', accountStatus: 'active', fullName: 'Chisomo Banda' },
        }) as never,
    });

    const mismatchRes = await handler(
      taskCreateRequest({
          customerId: 'different-customer-uid',
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid basket',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
      }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab318')
    );
    expect(mismatchRes.status).toBe(403);

    const missingDescRes = await handler(
      taskCreateRequest({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: '   ',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
      }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab319')
    );
    expect(missingDescRes.status).toBe(400);
    expect((await missingDescRes.json()).error).toBe('INVALID_DESCRIPTION');

    const prepaidViolationRes = await handler(
      taskCreateRequest({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid groceries',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
          hasItemBudget: true,
          itemBudgetMWK: 20000,
      }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab320')
    );
    expect(prepaidViolationRes.status).toBe(400);
    expect((await prepaidViolationRes.json()).error).toBe('PREPAID_ONLY_CATEGORY');

    const badAreaRes = await handler(
      taskCreateRequest({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid groceries',
          customerPhone: '+265 999 112 233',
          pickup: { area: 'Area 15', landmark: 'Corner Shop' },
          destination: { area: 'Old Town', landmark: 'Main Post Office' },
      }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab321')
    );
    expect(badAreaRes.status).toBe(400);
    expect((await badAreaRes.json()).error).toBe('UNAPPROVED_PICKUP_AREA');

    const badPhoneRes = await handler(
      taskCreateRequest({
          cityHub: 'Lilongwe',
          category: 'grocery_market',
          description: 'Collect prepaid groceries',
          customerPhone: '1234',
          pickup: { area: 'Area 47', landmark: 'Sana' },
          destination: { area: 'Old Town', landmark: 'Post Office' },
      }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab322')
    );
    expect(badPhoneRes.status).toBe(400);
    expect((await badPhoneRes.json()).error).toBe('INVALID_PHONE');

    const okRes = await handler(
      taskCreateRequest({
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
          preferredDate: '2099-11-23',
          isScheduled: true,
      }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab323')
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
    expect(okJson.task.securityPinHash).toBeUndefined();

    const storedTask = db.collections.get('tasks')?.get(okJson.task.id);
    expect(storedTask).toBeTruthy();
    expect(storedTask?.securityPin).toBeUndefined();
    expect(storedTask?.securityPinHash).toBeUndefined();

    const storedSecret = db.subCollectionsByDoc
      .get(`tasks/${okJson.task.id}`)
      ?.get('secrets')
      ?.get('handover');
    expect(storedSecret).toBeTruthy();
    expect(String(storedSecret?.securityPin)).toMatch(/^[0-9]{4}$/);
    expect(storedSecret?.securityPinHash).toBeUndefined();

    const verificationSecret = db.subCollectionsByDoc
      .get(`tasks/${okJson.task.id}`)
      ?.get('secrets')
      ?.get('handover_verification');
    expect(String(verificationSecret?.securityPinHash)).toMatch(/^[a-f0-9]{64}$/);

    // --- Price-drift guard -------------------------------------------------
    // The customer's quoted figure must equal the authoritative fare. A stale
    // or tampered quote is refused rather than charged silently.
    const quotedBase = {
      cityHub: 'Lilongwe',
      category: 'pickup_delivery',
      description: 'Collect sealed parcel and deliver',
      customerPhone: '+265 999 112 233',
      pickup: { area: 'Area 47 Sector 3', landmark: 'Near Gate 2' },
      destination: { area: 'City Centre', landmark: 'Civic Offices' },
      travelDistanceRange: 'short_trip',
      urgency: 'express',
      preferredTime: '14:00',
      preferredDate: '2099-11-23',
      isScheduled: true,
    };

    const driftRes = await handler(
      taskCreateRequest({ ...quotedBase, quotedFareMWK: 7500 }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab330')
    );
    expect(driftRes.status).toBe(409);
    const driftJson = await driftRes.json();
    expect(driftJson.error).toBe('PRICE_CHANGED');
    expect(driftJson.authoritativeFareMWK).toBe(10000);
    expect(driftJson.quotedFareMWK).toBe(7500);

    const matchingQuoteRes = await handler(
      taskCreateRequest({ ...quotedBase, quotedFareMWK: 10000 }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab331')
    );
    expect(matchingQuoteRes.status).toBe(201);
    expect((await matchingQuoteRes.json()).task.estimatedFareMWK).toBe(10000);

    const stringQuoteRes = await handler(
      taskCreateRequest({ ...quotedBase, quotedFareMWK: '10000' }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab332')
    );
    expect(stringQuoteRes.status).toBe(409);
    expect((await stringQuoteRes.json()).error).toBe('PRICE_CHANGED');

    // -----------------------------------------------------------------------

    const replayPayload = {
      cityHub: 'Lilongwe',
      category: 'pickup_delivery',
      description: 'Collect sealed parcel and deliver',
      customerPhone: '+265 999 112 233',
      pickup: { area: 'Area 47 Sector 3', landmark: 'Near Gate 2' },
      destination: { area: 'City Centre', landmark: 'Civic Offices' },
      travelDistanceRange: 'short_trip',
      urgency: 'express',
      preferredTime: '14:00',
      preferredDate: '2099-11-23',
      isScheduled: true,
    };
    const replayRes = await handler(
      taskCreateRequest(replayPayload, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab323')
    );
    expect(replayRes.status).toBe(200);
    const replayJson = await replayRes.json();
    expect(replayJson.replayed).toBe(true);
    expect(replayJson.task.id).toBe(okJson.task.id);

    const conflictRes = await handler(
      taskCreateRequest(
        { ...replayPayload, description: 'A materially changed errand description' },
        '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab323'
      )
    );
    expect(conflictRes.status).toBe(409);
    expect((await conflictRes.json()).error).toBe('IDEMPOTENCY_PAYLOAD_CONFLICT');

    const differentCustomerHandler = createTasksCreateHandler({
      getDb: () => db as never,
      getAdminTransactionDb: () => db as never,
      verifyToken: async () =>
        ({
          uid: 'customer-uid-2',
          email: 'cust2@example.mw',
          emailVerified: true,
          profile: { role: 'customer', accountStatus: 'active', fullName: 'Other Customer' },
        }) as never,
    });
    const crossCustomerRes = await differentCustomerHandler(
      taskCreateRequest(replayPayload, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab323')
    );
    expect(crossCustomerRes.status).toBe(409);
    expect((await crossCustomerRes.json()).error).toBe('IDEMPOTENCY_CUSTOMER_CONFLICT');

// Atomic batch rollback leaves zero partial docs when commit fails
    const failingBatchDb = createMemoryDb(
      {
        pilotConfigurations: {
          current: backendPilot.BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
        },
      },
      { failTransaction: true }
    );
    const failingBatchHandler = createTasksCreateHandler({
      getDb: () => failingBatchDb as never,
      getAdminTransactionDb: () => failingBatchDb as never,
      verifyToken: async () =>
        ({
          uid: 'customer-uid-1',
          email: 'cust@example.mw',
          emailVerified: true,
          profile: { role: 'customer', accountStatus: 'active', fullName: 'Chisomo Banda' },
        }) as never,
    });
    const batchErrRes = await failingBatchHandler(
      taskCreateRequest({
        cityHub: 'Lilongwe',
        category: 'pickup_delivery',
        description: 'Collect sealed parcel',
        customerPhone: '+265 999 112 233',
        pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
        destination: { area: 'Old Town', landmark: 'Civic Offices' },
      }, '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab324')
    );
    expect(batchErrRes.status).toBe(500);
    expect(failingBatchDb.collections.get('tasks')?.size ?? 0).toBe(0);
    expect(failingBatchDb.subCollectionsByDoc.size).toBe(0);
  });
});
