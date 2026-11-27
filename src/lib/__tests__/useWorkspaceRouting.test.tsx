// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { UserProfile } from '../../types';

/**
 * Unit tests for the extracted workspace routing logic in src/lib/useWorkspaceRouting.ts.
 *
 * Covers the app's security-sensitive frontend routing gates:
 * - /customer, /runner deep-link workspace restoration (PayChangu redirect returns)
 * - /admin and /login_admin deep-link admin route detection
 * - per-portal routing decisions: admin route vs admin modal vs auth gate,
 *   runner dispatch vs runner workspace vs auth gate, customer portal vs auth gate
 * - post-auth target wiring (postAuthTarget) for each sign-in entry point
 *
 * Note: useWorkspaceRouting touches `window.location` for deep-link detection.
 * We therefore test both the pure routing handlers and the mount-time effect
 * by adjusting window.history.pushState before rendering the hook.
 */

// Minimal React hook test harness without @testing-library/react:
// render the hook inside a throwaway component using react-dom/client.
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';

const mockAuthHelpers = vi.hoisted(() => ({
  canAccessCustomerWorkspace: vi.fn(),
  canAccessRunnerWorkspace: vi.fn(),
  canAccessRunnerDispatchPortal: vi.fn(),
  isActiveOpsAdminProfile: vi.fn(),
}));

vi.mock('../workspaceAccess', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../workspaceAccess')>()),
  ...mockAuthHelpers,
}));

vi.mock('../opsAuthorization', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../opsAuthorization')>()),
  isActiveOpsAdminProfile: mockAuthHelpers.isActiveOpsAdminProfile,
}));

const { useWorkspaceRouting } = await import('../useWorkspaceRouting');

type HookShape = ReturnType<typeof useWorkspaceRouting>;

let container: HTMLDivElement | null = null;
let root: Root | null = null;
const captured: { latest: HookShape | null } = { latest: null };

function TestProbe(props: { args: Parameters<typeof useWorkspaceRouting>[0] }) {
  const result = useWorkspaceRouting(props.args);
  captured.latest = result;
  return null;
}

async function renderHook(args: Parameters<typeof useWorkspaceRouting>[0]) {
  if (root && container) {
    // Re-render in place so state updates from prior handler calls are reflected
    await new Promise<void>((resolve) => {
      root!.render(React.createElement(TestProbe, { args }));
      setTimeout(resolve, 0);
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return;
  }
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  // Two macrotask ticks let React commit and run mount effects before assertions.
  await new Promise<void>((resolve) => {
    root!.render(React.createElement(TestProbe, { args }));
    setTimeout(resolve, 0);
  });
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

function unmountHook() {
  if (root) {
    root.unmount();
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
  captured.latest = null;
}

function setWindowPath(path: string) {
  window.history.pushState({}, '', path);
}

function baseArgs(overrides: Partial<Parameters<typeof useWorkspaceRouting>[0]> = {}) {
  return {
    user: null,
    profile: null as UserProfile | null,
    isAuthenticated: false,
    isPrototypeSession: false,
    emailVerified: false,
    loading: false,
    ...overrides,
  };
}

const customerProfile: UserProfile = {
  uid: 'cust-1',
  role: 'customer',
  fullName: 'Customer One',
  email: 'c1@example.com',
  accountStatus: 'active',
  emailVerified: true,
};

const runnerProfile: UserProfile = {
  uid: 'run-1',
  role: 'runner',
  fullName: 'Runner One',
  email: 'r1@example.com',
  accountStatus: 'active',
  emailVerified: true,
};

const adminProfile: UserProfile = {
  uid: 'adm-1',
  role: 'operations_admin',
  fullName: 'Ops Admin',
  email: 'a1@example.com',
  accountStatus: 'active',
  emailVerified: true,
};

describe('useWorkspaceRouting — deep-link workspace restoration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setWindowPath('/');
  });

  afterEach(() => {
    unmountHook();
    setWindowPath('/');
  });

  it('flags /admin deep link as admin route on mount', async () => {
    setWindowPath('/admin');
    await renderHook(baseArgs());
    // Allow the mount effect to flush
    await new Promise((r) => setTimeout(r, 0));
    await renderHook(baseArgs());
    expect(captured.latest?.isAdminRoute).toBe(true);
  });

  it('flags /login_admin deep link as admin route on mount', async () => {
    setWindowPath('/login_admin');
    await renderHook(baseArgs());
    expect(captured.latest?.isAdminRoute).toBe(true);
  });

  it('opens customer portal modal for accessible /customer deep link', async () => {
    mockAuthHelpers.canAccessCustomerWorkspace.mockReturnValue(true);
    setWindowPath('/customer');
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
    expect(captured.latest?.activePortalModal).toBe('customer');
    expect(captured.latest?.isAuthModalOpen).toBe(false);
  });

  it('opens auth modal with customer_workspace target for unauthenticated /customer deep link', async () => {
    mockAuthHelpers.canAccessCustomerWorkspace.mockReturnValue(false);
    setWindowPath('/customer');
    await renderHook(baseArgs());
    expect(captured.latest?.activePortalModal).toBeNull();
    expect(captured.latest?.isAuthModalOpen).toBe(true);
    expect(captured.latest?.authModalRole).toBe('customer');
    expect(captured.latest?.postAuthTarget).toBe('customer_workspace');
  });

  it('opens runner workspace for accessible /runner deep link', async () => {
    mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(true);
    setWindowPath('/runner');
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
    expect(captured.latest?.isRunnerWorkspaceOpen).toBe(true);
  });

  it('opens auth modal with runner_workspace target for unauthenticated /runner deep link', async () => {
    mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(false);
    setWindowPath('/runner');
    await renderHook(baseArgs());
    expect(captured.latest?.isAuthModalOpen).toBe(true);
    expect(captured.latest?.authModalRole).toBe('runner');
    expect(captured.latest?.postAuthTarget).toBe('runner_workspace');
  });

  it('opens customer portal for verified-but-unverified-email customer on /customer deep link', async () => {
    mockAuthHelpers.canAccessCustomerWorkspace.mockReturnValue(false);
    setWindowPath('/customer');
    await renderHook(
      baseArgs({
        isAuthenticated: true,
        emailVerified: false,
        profile: { ...customerProfile, emailVerified: false },
      })
    );
    expect(captured.latest?.activePortalModal).toBe('customer');
  });

  it('opens runner workspace for unverified-email runner on /runner deep link', async () => {
    mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(false);
    setWindowPath('/runner');
    await renderHook(
      baseArgs({
        isAuthenticated: true,
        emailVerified: false,
        profile: { ...runnerProfile, emailVerified: false },
      })
    );
    expect(captured.latest?.isRunnerWorkspaceOpen).toBe(true);
  });

  it('treats non-workspace paths as handled without opening anything', async () => {
    setWindowPath('/');
    await renderHook(baseArgs());
    expect(captured.latest?.activePortalModal).toBeNull();
    expect(captured.latest?.isAuthModalOpen).toBe(false);
    expect(captured.latest?.isRunnerWorkspaceOpen).toBe(false);
  });
});

describe('useWorkspaceRouting — portal access gates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setWindowPath('/');
  });

  afterEach(() => {
    unmountHook();
    setWindowPath('/');
  });

  describe('customer portal', () => {
    it('opens customer portal when authenticated and not prototype', async () => {
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
      captured.latest!.openPortalModal('customer');
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
      expect(captured.latest?.activePortalModal).toBe('customer');
      expect(captured.latest?.isAuthModalOpen).toBe(false);
    });

    it('gates customer portal behind auth modal for unauthenticated users', async () => {
      await renderHook(baseArgs());
      captured.latest!.openPortalModal('customer');
      await renderHook(baseArgs());
      expect(captured.latest?.activePortalModal).toBeNull();
      expect(captured.latest?.isAuthModalOpen).toBe(true);
      expect(captured.latest?.authModalRole).toBe('customer');
      expect(captured.latest?.postAuthTarget).toBe('customer_workspace');
    });

    it('gates customer portal behind auth modal for prototype sessions', async () => {
      await renderHook(baseArgs({ isAuthenticated: true, isPrototypeSession: true }));
      captured.latest!.openPortalModal('customer');
      await renderHook(baseArgs({ isAuthenticated: true, isPrototypeSession: true }));
      expect(captured.latest?.isAuthModalOpen).toBe(true);
      expect(captured.latest?.postAuthTarget).toBe('customer_workspace');
    });
  });

  describe('runner portal', () => {
    it('opens runner dispatch portal when runner has dispatch access', async () => {
      mockAuthHelpers.canAccessRunnerDispatchPortal.mockReturnValue(true);
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
      captured.latest!.openPortalModal('runner');
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
      expect(captured.latest?.activePortalModal).toBe('runner');
      expect(captured.latest?.runnerPortalInitialTab).toBe('available');
    });

    it('falls back to runner workspace (not dispatch) for unverified runners', async () => {
      mockAuthHelpers.canAccessRunnerDispatchPortal.mockReturnValue(false);
      mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(true);
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
      captured.latest!.openPortalModal('runner');
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
      expect(captured.latest?.activePortalModal).toBeNull();
      expect(captured.latest?.isRunnerWorkspaceOpen).toBe(true);
    });

    it('falls back to runner workspace for verified-but-pending runners with unverified email', async () => {
      mockAuthHelpers.canAccessRunnerDispatchPortal.mockReturnValue(false);
      mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(false);
      await renderHook(
        baseArgs({
          isAuthenticated: true,
          emailVerified: false,
          profile: { ...runnerProfile, emailVerified: false },
        })
      );
      captured.latest!.openPortalModal('runner');
      await renderHook(
        baseArgs({
          isAuthenticated: true,
          emailVerified: false,
          profile: { ...runnerProfile, emailVerified: false },
        })
      );
      expect(captured.latest?.activePortalModal).toBeNull();
      expect(captured.latest?.isRunnerWorkspaceOpen).toBe(true);
    });

    it('routes to auth modal for unauthenticated runner portal request', async () => {
      mockAuthHelpers.canAccessRunnerDispatchPortal.mockReturnValue(false);
      mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(false);
      await renderHook(baseArgs());
      captured.latest!.openPortalModal('runner');
      await renderHook(baseArgs());
      expect(captured.latest?.isAuthModalOpen).toBe(true);
      expect(captured.latest?.authModalRole).toBe('runner');
      expect(captured.latest?.postAuthTarget).toBe('runner_workspace');
    });
  });

  describe('admin portal', () => {
    it('navigates to /admin route when active ops admin is authenticated', async () => {
      mockAuthHelpers.isActiveOpsAdminProfile.mockReturnValue(true);
      const pushSpy = vi.spyOn(window.history, 'pushState').mockImplementation(() => { });
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true, profile: adminProfile }));
      captured.latest!.openPortalModal('admin');
      expect(mockAuthHelpers.isActiveOpsAdminProfile).toHaveBeenCalledWith(adminProfile);
      expect(pushSpy).toHaveBeenCalledWith({}, '', '/admin');
      pushSpy.mockRestore();
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true, profile: adminProfile }));
      expect(captured.latest?.isAdminRoute).toBe(true);
    });

    it('falls back to admin portal modal for non-admin users', async () => {
      mockAuthHelpers.isActiveOpsAdminProfile.mockReturnValue(false);
      const pushSpy = vi.spyOn(window.history, 'pushState').mockImplementation(() => { });
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true, profile: customerProfile }));
      captured.latest!.openPortalModal('admin');
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true, profile: customerProfile }));
      expect(pushSpy).not.toHaveBeenCalled();
      await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true, profile: customerProfile }));
      expect(captured.latest?.activePortalModal).toBe('admin');
      expect(captured.latest?.isAdminRoute).toBe(false);
      pushSpy.mockRestore();
    });

    it('blocks admin route for prototype sessions', async () => {
      mockAuthHelpers.isActiveOpsAdminProfile.mockReturnValue(true);
      const pushSpy = vi.spyOn(window.history, 'pushState').mockImplementation(() => { });
      await renderHook(
        baseArgs({ isAuthenticated: true, isPrototypeSession: true, emailVerified: true, profile: adminProfile })
      );
      captured.latest!.openPortalModal('admin');
      await renderHook(
        baseArgs({ isAuthenticated: true, isPrototypeSession: true, emailVerified: true, profile: adminProfile })
      );
      expect(captured.latest?.activePortalModal).toBe('admin');
      expect(captured.latest?.isAdminRoute).toBe(false);
      pushSpy.mockRestore();
    });
  });
});

describe('useWorkspaceRouting — runner workspace & workspace choice routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setWindowPath('/');
  });

  afterEach(() => {
    unmountHook();
    setWindowPath('/');
  });

  it('opens runner workspace for verified dispatch-eligible runner', async () => {
    mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(true);
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
    captured.latest!.openRunnerWorkspace();
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
    expect(captured.latest?.isRunnerWorkspaceOpen).toBe(true);
    expect(captured.latest?.isAuthModalOpen).toBe(false);
  });

  it('opens runner workspace for runner with unverified email (verification gate)', async () => {
    mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(false);
    await renderHook(
      baseArgs({
        isAuthenticated: true,
        emailVerified: false,
        profile: { ...runnerProfile, emailVerified: false },
      })
    );
    captured.latest!.openRunnerWorkspace();
    await renderHook(
      baseArgs({
        isAuthenticated: true,
        emailVerified: false,
        profile: { ...runnerProfile, emailVerified: false },
      })
    );
    expect(captured.latest?.isRunnerWorkspaceOpen).toBe(true);
  });

  it('routes unauthenticated runner workspace request to auth modal with runner_workspace target', async () => {
    mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(false);
    await renderHook(baseArgs());
    captured.latest!.openRunnerWorkspace();
    await renderHook(baseArgs());
    expect(captured.latest?.isAuthModalOpen).toBe(true);
    expect(captured.latest?.authModalRole).toBe('runner');
    expect(captured.latest?.postAuthTarget).toBe('runner_workspace');
  });

  it('opens workspace choice modal for authenticated non-runner without runner access', async () => {
    mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(false);
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true, profile: customerProfile }));
    captured.latest!.openRunnerWorkspace();
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true, profile: customerProfile }));
    expect(captured.latest?.isWorkspaceChoiceOpen).toBe(true);
    expect(captured.latest?.isRunnerWorkspaceOpen).toBe(false);
    expect(captured.latest?.isAuthModalOpen).toBe(false);
  });

  it('opens auth modal for prototype session runner workspace request', async () => {
    mockAuthHelpers.canAccessRunnerWorkspace.mockReturnValue(false);
    await renderHook(baseArgs({ isAuthenticated: true, isPrototypeSession: true, emailVerified: true }));
    captured.latest!.openRunnerWorkspace();
    await renderHook(baseArgs({ isAuthenticated: true, isPrototypeSession: true, emailVerified: true }));
    expect(captured.latest?.isAuthModalOpen).toBe(true);
    expect(captured.latest?.postAuthTarget).toBe('runner_workspace');
  });

  it('opens runner dispatch portal with specified tab from workspace', async () => {
    mockAuthHelpers.canAccessRunnerDispatchPortal.mockReturnValue(true);
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
    captured.latest!.openRunnerPortalFromWorkspace('earnings');
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
    expect(captured.latest?.activePortalModal).toBe('runner');
    expect(captured.latest?.runnerPortalInitialTab).toBe('earnings');
  });

  it('falls back to runner workspace when dispatch portal is not accessible', async () => {
    mockAuthHelpers.canAccessRunnerDispatchPortal.mockReturnValue(false);
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
    captured.latest!.openRunnerPortalFromWorkspace('updates');
    await renderHook(baseArgs({ isAuthenticated: true, emailVerified: true }));
    expect(captured.latest?.activePortalModal).toBeNull();
    expect(captured.latest?.isRunnerWorkspaceOpen).toBe(true);
  });
});

describe('useWorkspaceRouting — auth modal helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setWindowPath('/');
  });

  afterEach(() => {
    unmountHook();
    setWindowPath('/');
  });

  it('openAuthModal sets mode, role and post-auth target', async () => {
    await renderHook(baseArgs());
    captured.latest!.openAuthModal('register', 'runner', 'runner_apply');
    await renderHook(baseArgs());
    expect(captured.latest?.isAuthModalOpen).toBe(true);
    expect(captured.latest?.authModalMode).toBe('register');
    expect(captured.latest?.authModalRole).toBe('runner');
    expect(captured.latest?.postAuthTarget).toBe('runner_apply');
  });

  it('openAuthModal defaults to login/customer with no target', async () => {
    await renderHook(baseArgs());
    captured.latest!.openAuthModal();
    await renderHook(baseArgs());
    expect(captured.latest?.isAuthModalOpen).toBe(true);
    expect(captured.latest?.authModalMode).toBe('login');
    expect(captured.latest?.authModalRole).toBe('customer');
    expect(captured.latest?.postAuthTarget).toBeNull();
  });

  it('clears auth modal state via setters', async () => {
    await renderHook(baseArgs());
    captured.latest!.openAuthModal('register', 'runner', 'runner_apply');
    captured.latest!.setIsAuthModalOpen(false);
    captured.latest!.setPostAuthTarget(null);
    await renderHook(baseArgs());
    expect(captured.latest?.isAuthModalOpen).toBe(false);
    expect(captured.latest?.postAuthTarget).toBeNull();
  });
});
