import { describe, it, expect, vi } from 'vitest';
import { runSuperAdminBootstrap, PRODUCTION_PROJECT_ID, DEFAULT_SUPER_ADMIN_EMAIL } from '../../scripts/bootstrapSuperAdmin';

describe('TUMA Super Admin Bootstrap Production Safety Patch', () => {
  const mockAuthAdmin = {
    getUserByEmail: vi.fn(async () => ({ uid: 'user-123', email: DEFAULT_SUPER_ADMIN_EMAIL, emailVerified: true })),
    createUser: vi.fn(async () => ({ uid: 'user-123', email: DEFAULT_SUPER_ADMIN_EMAIL })),
  };

  const mockDb = {
    collection: vi.fn((name: string) => ({
      doc: vi.fn((id: string) => ({
        get: vi.fn(async () => ({ exists: false, data: () => null })),
      })),
    })),
    runTransaction: vi.fn(async (fn) => {
      const mockTx = {
        get: vi.fn(async () => ({ exists: false, data: () => null })),
        set: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
      };
      return await fn(mockTx);
    }),
    app: { options: { projectId: 'tuma-staging' } },
  };

  const serverTimestamp = () => 'SERVER_TS';

  it('1. Rejects execution against production project ID (tumaapp-2dbae)', async () => {
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
        { targetProjectId: PRODUCTION_PROJECT_ID, confirm: true }
      )
    ).rejects.toThrow(/CRITICAL SAFETY LOCKOUT/);
  });

  it('2. Rejects execution when missing explicit target project ID', async () => {
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
        { targetProjectId: '', confirm: true }
      )
    ).rejects.toThrow(/Explicit target project ID is required/);
  });

  it('3. Rejects execution when credentials resolve to a different project than target', async () => {
    const mismatchDb = {
      ...mockDb,
      app: { options: { projectId: 'other-project' } },
    };
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mismatchDb, serverTimestamp },
        { targetProjectId: 'tuma-staging', confirm: true }
      )
    ).rejects.toThrow(/Project ID mismatch/);
  });

  it('4. Rejects execution when missing confirmation flag (--confirm)', async () => {
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
        { targetProjectId: 'tuma-staging', confirm: false }
      )
    ).rejects.toThrow(/Explicit confirmation flag \(--confirm\) is required/);
  });

  it('5. Passes safety checks with correct staging project ID and confirmation', async () => {
    const res = await runSuperAdminBootstrap(
      { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
      { targetProjectId: 'tuma-staging', confirm: true }
    );
    expect(res.status).toBe('bootstrapped');
    expect(res.email).toBe(DEFAULT_SUPER_ADMIN_EMAIL);
  });

  it('6. Enforces email restriction (only info@tumamw.com allowed)', async () => {
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
        { email: 'hacker@tumamw.com', targetProjectId: 'tuma-staging', confirm: true }
      )
    ).rejects.toThrow(/Initial bootstrap is restricted to/);
  });

  it('7. Preserves idempotency when already bootstrapped as active super_admin', async () => {
    const activeDb = {
      ...mockDb,
      db: {
        ...mockDb,
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({ role: 'super_admin', accountStatus: 'active' }),
            })),
          })),
        })),
        runTransaction: vi.fn(async (fn) => {
          const mockTx = {
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({ role: 'super_admin', accountStatus: 'active' }),
            })),
            set: vi.fn(),
            update: vi.fn(),
            create: vi.fn(),
          };
          return await fn(mockTx);
        }),
        app: { options: { projectId: 'tuma-staging' } },
      },
    };

    const res = await runSuperAdminBootstrap(
      { authAdmin: mockAuthAdmin, db: activeDb.db, serverTimestamp },
      { targetProjectId: 'tuma-staging', confirm: true }
    );
    expect(res.status).toBe('already_bootstrapped');
  });
});
