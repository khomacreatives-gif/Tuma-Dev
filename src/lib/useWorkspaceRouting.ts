import { useEffect, useState } from 'react';
import type { UserProfile } from '../types';
import { isActiveOpsAdminProfile } from './opsAuthorization';
import {
  canAccessCustomerWorkspace,
  canAccessRunnerDispatchPortal,
  canAccessRunnerWorkspace,
} from './workspaceAccess';

export type PostAuthTarget =
  | 'customer_workspace'
  | 'runner_workspace'
  | 'hire_runner'
  | 'online_provider_apply'
  | 'online_service_detail'
  | 'runner_apply'
  | null;

export type AuthModalMode = 'login' | 'register';
export type AuthModalRole = 'customer' | 'runner';
export type PortalModal = 'customer' | 'runner' | 'admin';
export type RunnerPortalTab = 'available' | 'my_tasks' | 'updates' | 'earnings';

export interface WorkspaceAuthContext {
  user?: { uid?: string; emailVerified?: boolean } | null;
  profile: UserProfile | null;
  isAuthenticated: boolean;
  isPrototypeSession: boolean;
  emailVerified: boolean;
}

export interface UseWorkspaceRoutingArgs extends WorkspaceAuthContext {
  loading: boolean;
}

export interface UseWorkspaceRoutingResult {
  /** Handlers forwarded to Navbar/Footer/sections */
  openPortalModal: (portal: PortalModal) => void;
  openRunnerWorkspace: () => void;
  openRunnerPortalFromWorkspace: (tab?: RunnerPortalTab) => void;
  openAuthModal: (
    mode?: AuthModalMode,
    defaultRole?: AuthModalRole,
    nextTarget?: PostAuthTarget
  ) => void;
  /** Auth modal state and setters */
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authModalMode: AuthModalMode;
  setAuthModalMode: (mode: AuthModalMode) => void;
  authModalRole: AuthModalRole;
  setAuthModalRole: (role: AuthModalRole) => void;
  postAuthTarget: PostAuthTarget;
  setPostAuthTarget: (target: PostAuthTarget) => void;
  /** Workspace modal state */
  runnerPortalInitialTab: RunnerPortalTab;
  setRunnerPortalInitialTab: (tab: RunnerPortalTab) => void;
  activePortalModal: PortalModal | null;
  setActivePortalModal: (portal: PortalModal | null) => void;
  isRunnerWorkspaceOpen: boolean;
  setIsRunnerWorkspaceOpen: (open: boolean) => void;
  isWorkspaceChoiceOpen: boolean;
  setIsWorkspaceChoiceOpen: (open: boolean) => void;
  isAdminRoute: boolean;
  setIsAdminRoute: (open: boolean) => void;
}

/**
 * Centralizes workspace-access gating and route-aware behaviour for the app shell.
 * - Builds a single `accessParams` object consumed by every workspaceAccess helper.
 * - Restores the correct role workspace when returning from a PayChangu redirect
 *   (/customer or /runner deep links).
 * - Provides per-portal routing decisions (admin route vs admin modal vs auth gate;
 *   runner dispatch vs runner workspace vs auth gate; customer portal vs auth gate).
 */
export function useWorkspaceRouting(args: UseWorkspaceRoutingArgs): UseWorkspaceRoutingResult {
  const {
    user,
    profile,
    isAuthenticated,
    isPrototypeSession,
    emailVerified,
    loading,
  } = args;

  const [isAdminRoute, setIsAdminRoute] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');
  const [authModalRole, setAuthModalRole] = useState<AuthModalRole>('customer');
  const [postAuthTarget, setPostAuthTarget] = useState<PostAuthTarget>(null);
  const [activePortalModal, setActivePortalModal] = useState<PortalModal | null>(null);
  const [runnerPortalInitialTab, setRunnerPortalInitialTab] = useState<RunnerPortalTab>('available');
  const [isRunnerWorkspaceOpen, setIsRunnerWorkspaceOpen] = useState(false);
  const [isWorkspaceChoiceOpen, setIsWorkspaceChoiceOpen] = useState(false);
  const [initialRouteHandled, setInitialRouteHandled] = useState(false);

  // Detect deep-linked admin route on first mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      if (path === '/login_admin' || path === '/admin') {
        setIsAdminRoute(true);
      }
    }
  }, []);

  // Reopen the appropriate role workspace when returning from PayChangu redirect (/customer or /runner)
  useEffect(() => {
    if (typeof window === 'undefined' || loading || initialRouteHandled) return;
    const path = window.location.pathname;
    const accessParams = { user, profile, isAuthenticated, isPrototypeSession, emailVerified };

    if (path === '/customer') {
      setInitialRouteHandled(true);
      const isUnverifiedCustomer =
        isAuthenticated && !isPrototypeSession && profile?.role === 'customer' && !emailVerified;
      if (canAccessCustomerWorkspace(accessParams) || isUnverifiedCustomer) {
        setActivePortalModal('customer');
      } else if (!isAuthenticated) {
        setAuthModalMode('login');
        setAuthModalRole('customer');
        setPostAuthTarget('customer_workspace');
        setIsAuthModalOpen(true);
      }
    } else if (path === '/runner') {
      setInitialRouteHandled(true);
      const isUnverifiedRunner =
        isAuthenticated && !isPrototypeSession && profile?.role === 'runner' && !emailVerified;
      if (canAccessRunnerWorkspace(accessParams) || isUnverifiedRunner) {
        setIsRunnerWorkspaceOpen(true);
      } else if (!isAuthenticated) {
        setAuthModalMode('login');
        setAuthModalRole('runner');
        setPostAuthTarget('runner_workspace');
        setIsAuthModalOpen(true);
      }
    } else {
      setInitialRouteHandled(true);
    }
  }, [loading, initialRouteHandled, user, profile, isAuthenticated, isPrototypeSession, emailVerified]);

  const openAuthModal = (
    mode: AuthModalMode = 'login',
    defaultRole: AuthModalRole = 'customer',
    nextTarget: PostAuthTarget = null
  ) => {
    setAuthModalMode(mode);
    setAuthModalRole(defaultRole);
    setPostAuthTarget(nextTarget);
    setIsAuthModalOpen(true);
  };

  const openRunnerWorkspace = () => {
    const accessParams = { user, profile, isAuthenticated, isPrototypeSession, emailVerified };
    if (!isAuthenticated || isPrototypeSession) {
      openAuthModal('login', 'runner', 'runner_workspace');
      return;
    }
    const isUnverifiedRunner = profile?.role === 'runner' && !emailVerified;
    if (canAccessRunnerWorkspace(accessParams) || isUnverifiedRunner) {
      setIsRunnerWorkspaceOpen(true);
    } else {
      setIsWorkspaceChoiceOpen(true);
    }
  };

  const openPortalModal = (portal: PortalModal) => {
    const accessParams = { user, profile, isAuthenticated, isPrototypeSession, emailVerified };

    if (portal === 'admin') {
      if (isActiveOpsAdminProfile(profile) && isAuthenticated && !isPrototypeSession) {
        window.history.pushState({}, '', '/admin');
        setIsAdminRoute(true);
      } else {
        setActivePortalModal('admin');
      }
      return;
    }

    if (portal === 'runner') {
      if (canAccessRunnerDispatchPortal(accessParams)) {
        setRunnerPortalInitialTab('available');
        setActivePortalModal('runner');
      } else {
        const isUnverifiedRunner =
          isAuthenticated && !isPrototypeSession && profile?.role === 'runner' && !emailVerified;
        if (canAccessRunnerWorkspace(accessParams) || isUnverifiedRunner) {
          // Pending, unverified, or not-yet-approved runners land in their workspace / verification gate, never live dispatch
          setIsRunnerWorkspaceOpen(true);
        } else {
          openAuthModal('login', 'runner', 'runner_workspace');
        }
      }
      return;
    }

    // Customer portal
    if (!isAuthenticated || isPrototypeSession) {
      openAuthModal('login', 'customer', 'customer_workspace');
      return;
    }
    setActivePortalModal('customer');
  };

  const openRunnerPortalFromWorkspace = (tab: RunnerPortalTab = 'available') => {
    const accessParams = { user, profile, isAuthenticated, isPrototypeSession, emailVerified };
    if (canAccessRunnerDispatchPortal(accessParams)) {
      setRunnerPortalInitialTab(tab);
      setActivePortalModal('runner');
    } else {
      setIsRunnerWorkspaceOpen(true);
    }
  };

  return {
    openPortalModal,
    openRunnerWorkspace,
    openRunnerPortalFromWorkspace,
    openAuthModal,
    isAuthModalOpen,
    setIsAuthModalOpen,
    authModalMode,
    setAuthModalMode,
    authModalRole,
    setAuthModalRole,
    postAuthTarget,
    setPostAuthTarget,
    runnerPortalInitialTab,
    setRunnerPortalInitialTab,
    activePortalModal,
    setActivePortalModal,
    isRunnerWorkspaceOpen,
    setIsRunnerWorkspaceOpen,
    isWorkspaceChoiceOpen,
    setIsWorkspaceChoiceOpen,
    isAdminRoute,
    setIsAdminRoute,
  };
}
