import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OnlineServiceListing } from '../types';

const mockGetDocs = vi.fn();

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    getDocs: (...args: unknown[]) => mockGetDocs(...args),
  };
});

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: null },
  db: { __mockDb: true },
  functions: { __mockFunctions: true },
}));

interface HookHarness {
  stateValues: unknown[];
  stateIndex: number;
  setters: Array<ReturnType<typeof vi.fn>>;
  effectCallbacks: Array<() => void>;
}

const hookHarness: HookHarness = {
  stateValues: [],
  stateIndex: 0,
  setters: [],
  effectCallbacks: [],
};

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    default: actual,
    useState: <T,>(initial: T | (() => T)) => {
      const idx = hookHarness.stateIndex;
      hookHarness.stateIndex += 1;
      const value =
        idx < hookHarness.stateValues.length
          ? (hookHarness.stateValues[idx] as T)
          : typeof initial === 'function'
            ? (initial as () => T)()
            : initial;
      if (!hookHarness.setters[idx]) {
        hookHarness.setters[idx] = vi.fn((next: T | ((prev: T) => T)) => {
          hookHarness.stateValues[idx] =
            typeof next === 'function' ? (next as (prev: T) => T)(hookHarness.stateValues[idx] as T) : next;
        });
      }
      return [value, hookHarness.setters[idx]] as const;
    },
    useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
    useEffect: (fn: () => void) => {
      hookHarness.effectCallbacks.push(fn);
    },
  };
});

import viteConfig from '../../vite.config';
import { OnlineServiceService } from '../services/onlineService.service';
import { OnlineServiceCatalogueView } from '../components/portals/OnlineServiceCatalogueView';

function makeSampleListing(overrides: Partial<OnlineServiceListing> = {}): OnlineServiceListing {
  return {
    id: 'ols-1',
    providerId: 'prov-1',
    providerName: 'Chisomo Advisory',
    providerRating: 4.9,
    categoryId: 'business_corporate',
    categoryTitle: 'Business and Corporate Services',
    title: 'Investor Business Plan',
    description: 'Comprehensive business plan for Malawi SMEs.',
    scopeOfWork: 'Executive summary and 3-year model',
    deliverables: ['PDF Document'],
    turnaroundTime: '3 days',
    startingPriceMWK: 25000,
    revisionsIncluded: 2,
    customerRequirements: 'Business overview',
    status: 'active',
    providerStatus: 'approved',
    createdAt: '2026-03-01T00:00:00.000Z',
    updatedAt: '2026-03-01T00:00:00.000Z',
    ...overrides,
  };
}

function findElement(
  node: React.ReactNode,
  predicate: (el: React.ReactElement<Record<string, unknown>>) => boolean
): React.ReactElement<Record<string, unknown>> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findElement(child, predicate);
      if (match) return match;
    }
    return null;
  }
  if (!React.isValidElement(node)) return null;
  const el = node as React.ReactElement<Record<string, unknown>>;
  if (predicate(el)) return el;
  return findElement(el.props.children as React.ReactNode, predicate);
}

function textContent(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  if (Array.isArray(node)) return node.map(textContent).join(' ');
  if (React.isValidElement(node)) {
    return textContent((node.props as Record<string, unknown>).children as React.ReactNode);
  }
  return '';
}

function resetHookState(values: {
  selectedCategory?: string;
  searchQuery?: string;
  listings?: OnlineServiceListing[];
  loading?: boolean;
  loadError?: string | null;
}) {
  hookHarness.stateValues = [
    values.selectedCategory ?? 'all',
    values.searchQuery ?? '',
    values.listings ?? [],
    values.loading ?? false,
    values.loadError ?? null,
  ];
  hookHarness.stateIndex = 0;
  hookHarness.setters = [];
  hookHarness.effectCallbacks = [];
}

describe('OnlineServiceService.getListings HTTP & error handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns listings on a successful HTTP 200 catalogue response', async () => {
    const sample = makeSampleListing();
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ success: true, listings: [sample], hasMore: false, nextCursor: null }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const listings = await OnlineServiceService.getListings('all');
    expect(fetchMock).toHaveBeenCalledWith('/api/online-catalogue?limit=50', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    expect(listings).toEqual([sample]);
    expect(mockGetDocs).not.toHaveBeenCalled();
  });

  it('returns an empty array on a successful HTTP 200 empty catalogue response', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ success: true, listings: [], hasMore: false, nextCursor: null }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const listings = await OnlineServiceService.getListings('all');
    expect(listings).toEqual([]);
    expect(mockGetDocs).not.toHaveBeenCalled();
  });

  it('reports HTTP 404 with an empty body clearly as an unavailable catalogue endpoint', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 }))
    );

    await expect(OnlineServiceService.getListings('all')).rejects.toThrow(
      'Online service catalogue endpoint is currently unavailable (HTTP 404).'
    );
  });

  it('preserves JSON error messages on HTTP 403 origin/access restrictions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: false,
            error: 'forbidden-origin',
            message: 'Origin is not permitted to access this endpoint.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    await expect(OnlineServiceService.getListings('all')).rejects.toThrow(
      'Origin is not permitted to access this endpoint.'
    );
  });

  it('handles HTTP 500 with both JSON and non-JSON error responses safely', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: 'internal',
            message: 'Unable to load online service listings right now. Please try again.',
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(new Response('<html>502/500 Gateway Error</html>', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(OnlineServiceService.getListings('all')).rejects.toThrow(
      'Unable to load online service listings right now. Please try again.'
    );
    await expect(OnlineServiceService.getListings('all')).rejects.toThrow(
      'The online service catalogue encountered a server error (HTTP 500). Please try again.'
    );
  });

  it('reports network failures without leaking raw internals or falling back to Firestore', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );

    await expect(OnlineServiceService.getListings('all')).rejects.toThrow(
      'Unable to reach the online service catalogue right now. Please check your connection and try again.'
    );
    expect(mockGetDocs).not.toHaveBeenCalled();
  });
});

describe('OnlineServiceCatalogueView loading, error, empty, populated, and retry states', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('does not show a misleading service count while loading', () => {
    resetHookState({ loading: true, listings: [], loadError: null });
    const html = renderToStaticMarkup(
      React.createElement(OnlineServiceCatalogueView, {
        onOpenApplyModal: vi.fn(),
        onSelectListing: vi.fn(),
      })
    );
    expect(html).toContain('Loading professional services...');
    expect(html).not.toContain('services available');
    expect(html).not.toContain('service available');
  });

  it('hides "0 services available" and shows error + Retry button on failure', () => {
    resetHookState({
      loading: false,
      listings: [],
      loadError: 'Online service catalogue endpoint is currently unavailable (HTTP 404).',
    });
    const html = renderToStaticMarkup(
      React.createElement(OnlineServiceCatalogueView, {
        onOpenApplyModal: vi.fn(),
        onSelectListing: vi.fn(),
      })
    );
    expect(html).toContain('Unable to load online services');
    expect(html).toContain('Online service catalogue endpoint is currently unavailable (HTTP 404).');
    expect(html).toContain('Retry');
    expect(html).not.toContain('0 services available');
  });

  it('shows "0 services available" and friendly empty state on HTTP 200 empty response', () => {
    resetHookState({ loading: false, listings: [], loadError: null });
    const html = renderToStaticMarkup(
      React.createElement(OnlineServiceCatalogueView, {
        onOpenApplyModal: vi.fn(),
        onSelectListing: vi.fn(),
      })
    );
    expect(html).toContain('0 services available');
    expect(html).toContain('No verified online services published yet.');
    expect(html).not.toContain('Unable to load online services');
  });

  it('displays accurate service count and listings when populated', () => {
    const items = [
      makeSampleListing({ id: 'ols-1', title: 'Executive CV Revamp', startingPriceMWK: 10000 }),
      makeSampleListing({ id: 'ols-2', title: 'Pitch Deck Design', startingPriceMWK: 20000 }),
    ];
    resetHookState({ loading: false, listings: items, loadError: null });
    const html = renderToStaticMarkup(
      React.createElement(OnlineServiceCatalogueView, {
        onOpenApplyModal: vi.fn(),
        onSelectListing: vi.fn(),
      })
    );
    expect(html).toContain('2 services available');
    expect(html).toContain('Executive CV Revamp');
    expect(html).toContain('Pitch Deck Design');
    expect(html).not.toContain('Unable to load online services');
  });

  it('invokes OnlineServiceService.getListings when Retry is triggered', async () => {
    const sample = makeSampleListing({ title: 'Recovered Service' });
    const getListingsSpy = vi
      .spyOn(OnlineServiceService, 'getListings')
      .mockResolvedValueOnce([sample]);

    resetHookState({
      selectedCategory: 'business_corporate',
      loading: false,
      listings: [],
      loadError: 'Online service catalogue endpoint is currently unavailable (HTTP 404).',
    });

    const elementTree = (OnlineServiceCatalogueView as unknown as (props: {
      onOpenApplyModal: () => void;
      onSelectListing: (listing: OnlineServiceListing) => void;
    }) => React.ReactElement)({
      onOpenApplyModal: vi.fn(),
      onSelectListing: vi.fn(),
    });

    const retryBtn = findElement(
      elementTree,
      (el) => el.type === 'button' && textContent(el).includes('Retry')
    );
    expect(retryBtn).not.toBeNull();
    await (retryBtn!.props.onClick as () => Promise<void>)();

    expect(getListingsSpy).toHaveBeenCalledTimes(1);
    expect(getListingsSpy).toHaveBeenCalledWith('business_corporate');
    expect(hookHarness.stateValues[2]).toEqual([sample]);
    expect(hookHarness.stateValues[4]).toBeNull();
  });
});

describe('Vite development proxy isolation for /api/*', () => {
  it('routes every /api/* route in dev mode to the local Netlify Dev server, with no production fallback', async () => {
    const configFn = viteConfig as (env: { command: 'serve' | 'build'; mode: string }) => {
      server?: {
        proxy?: Record<
          string,
          {
            target?: string;
            rewrite?: (path: string) => string;
            configure?: (proxy: {
              on: (event: string, cb: (...args: unknown[]) => void) => void;
            }) => void;
          }
        >;
      };
    };

    const devConfig = configFn({ command: 'serve', mode: 'development' });
    const buildConfig = configFn({ command: 'build', mode: 'production' });
    const testConfig = configFn({ command: 'serve', mode: 'test' });

    expect(buildConfig.server?.proxy).toBeUndefined();
    expect(testConfig.server?.proxy).toBeUndefined();

    const proxyMap = devConfig.server?.proxy || {};
    const keys = Object.keys(proxyMap);
    expect(keys).toHaveLength(1);

    const proxyKey = keys[0];
    const proxyRule = proxyMap[proxyKey];
    const matcher = new RegExp(proxyKey);

    // The migrated Netlify function stack is the only local API server; the
    // legacy Firebase Functions emulator on :5001 is not started by `npm run dev`.
    expect(proxyRule.target).toBe('http://127.0.0.1:8888');
    expect(JSON.stringify(devConfig)).not.toContain('tumaapp-2dbae');
    expect(JSON.stringify(devConfig)).not.toContain('tumamw.com');
    expect(JSON.stringify(devConfig)).not.toContain('127.0.0.1:5001');

    // Every /api/* route the client calls must be covered.
    expect(matcher.test('/api/online-catalogue')).toBe(true);
    expect(matcher.test('/api/online-catalogue?limit=50')).toBe(true);
    expect(matcher.test('/api/online-catalogue?categoryId=design_creative&limit=50&cursor=ols_1')).toBe(true);
    expect(matcher.test('/api/online-provider-status')).toBe(true);
    expect(matcher.test('/api/ask-tuma')).toBe(true);
    expect(matcher.test('/api/paychangu-init')).toBe(true);
    expect(matcher.test('/api/didit-session')).toBe(true);
    expect(matcher.test('/api/admin-management')).toBe(true);
    expect(matcher.test('/api/tasks-create')).toBe(true);
    expect(matcher.test('/api/pilot-config')).toBe(true);

    // Non-API routes (Vite client, assets, HMR) must NOT be proxied.
    expect(matcher.test('/@vite/client')).toBe(false);
    expect(matcher.test('/src/main.tsx')).toBe(false);
    expect(matcher.test('/')).toBe(false);

    // The path is forwarded verbatim — no emulator-style rewrite.
    expect(proxyRule.rewrite).toBeUndefined();

    // Unavailable local API server produces an explicit 503 JSON error instead of production fallback
    const listeners: Record<string, (...args: unknown[]) => void> = {};
    proxyRule.configure?.({
      on: (event, cb) => {
        listeners[event] = cb;
      },
    });
    expect(typeof listeners.error).toBe('function');

    let statusCode = 0;
    let headersWritten: Record<string, string> = {};
    let bodyWritten = '';
    listeners.error(new Error('connect ECONNREFUSED 127.0.0.1:8888'), {}, {
      headersSent: false,
      writeHead: (status: number, headers: Record<string, string>) => {
        statusCode = status;
        headersWritten = headers;
      },
      end: (chunk: string) => {
        bodyWritten = chunk;
      },
    });
    expect(statusCode).toBe(503);
    expect(headersWritten['Content-Type']).toBe('application/json');
    expect(JSON.parse(bodyWritten)).toMatchObject({
      success: false,
      error: 'api-server-unavailable',
    });
  });
});
