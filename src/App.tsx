import React, { useState, useEffect, Suspense, lazy } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { HeroSection } from './components/sections/HeroSection';
import { HowItWorksSection } from './components/sections/HowItWorksSection';
import { ServicesSection } from './components/sections/ServicesSection';
import { WhyTumaSection } from './components/sections/WhyTumaSection';
import { SafetyVerificationSection } from './components/sections/SafetyVerificationSection';
import { CoverageSection } from './components/sections/CoverageSection';
import { CtaSection } from './components/sections/CtaSection';

import type { TrustCentreTab } from './components/modals/TrustCentreModal';
import { TaskCategory, TaskUrgency, Task, OnlineServiceListing, UserProfile } from './types';
import { AdminDashboardView } from './components/views/AdminDashboardView';
import { AskTumaAssistant } from './components/common/AskTumaAssistant';
import { isActiveOpsAdminProfile } from './lib/opsAuthorization';
import {
  canAccessCustomerWorkspace,
  canAccessRunnerDispatchPortal,
  canAccessRunnerWorkspace,
} from './lib/workspaceAccess';

// Performance Optimization: Lazy-load modal overlays to drastically reduce initial bundle size for low-data conditions
const HireRunnerModal = lazy(() =>
  import('./components/modals/HireRunnerModal').then((m) => ({ default: m.HireRunnerModal }))
);
const RunnerApplyModal = lazy(() =>
  import('./components/modals/RunnerApplyModal').then((m) => ({ default: m.RunnerApplyModal }))
);
const CustomerTrackingModal = lazy(() =>
  import('./components/modals/CustomerTrackingModal').then((m) => ({ default: m.CustomerTrackingModal }))
);
const TrustCentreModal = lazy(() =>
  import('./components/modals/TrustCentreModal').then((m) => ({ default: m.TrustCentreModal }))
);
const EstimateCalculatorModal = lazy(() =>
  import('./components/portals/EstimateCalculatorModal').then((m) => ({ default: m.EstimateCalculatorModal }))
);
const CustomerPortalModal = lazy(() =>
  import('./components/portals/CustomerPortalModal').then((m) => ({ default: m.CustomerPortalModal }))
);
const RunnerPortalModal = lazy(() =>
  import('./components/portals/RunnerPortalModal').then((m) => ({ default: m.RunnerPortalModal }))
);
const AdminPortalModal = lazy(() =>
  import('./components/portals/AdminPortalModal').then((m) => ({ default: m.AdminPortalModal }))
);
const WorkspaceChoiceModal = lazy(() =>
  import('./components/modals/WorkspaceChoiceModal').then((m) => ({ default: m.WorkspaceChoiceModal }))
);
const RunnerWorkspaceModal = lazy(() =>
  import('./components/workspaces/RunnerWorkspaceModal').then((m) => ({ default: m.RunnerWorkspaceModal }))
);
const RunnerPreferencesModal = lazy(() =>
  import('./components/modals/RunnerPreferencesModal').then((m) => ({ default: m.RunnerPreferencesModal }))
);
const AuthModal = lazy(() =>
  import('./components/modals/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const KhomaCreativesModal = lazy(() =>
  import('./components/modals/KhomaCreativesModal').then((m) => ({ default: m.KhomaCreativesModal }))
);
const HowItWorksView = lazy(() =>
  import('./components/views/HowItWorksView').then((m) => ({ default: m.HowItWorksView }))
);
const OnlineServiceCatalogueView = lazy(() =>
  import('./components/portals/OnlineServiceCatalogueView').then((m) => ({ default: m.OnlineServiceCatalogueView }))
);
const OnlineProviderApplyModal = lazy(() =>
  import('./components/modals/OnlineProviderApplyModal').then((m) => ({ default: m.OnlineProviderApplyModal }))
);
const OnlineServiceDetailModal = lazy(() =>
  import('./components/modals/OnlineServiceDetailModal').then((m) => ({ default: m.OnlineServiceDetailModal }))
);

type PostAuthTarget =
  | 'customer_workspace'
  | 'runner_workspace'
  | 'hire_runner'
  | 'online_provider_apply'
  | 'online_service_detail'
  | 'runner_apply'
  | null;

function AppContent() {
  const { user, profile, loading, isAuthenticated, isPrototypeSession, emailVerified } = useAuth();

  const [isHowItWorksOpen, setIsHowItWorksOpen] = useState(false);
  const [isHireModalOpen, setIsHireModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<TaskCategory>('grocery_market');
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [isEstimatorModalOpen, setIsEstimatorModalOpen] = useState(false);
  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);
  const [isTrustCentreOpen, setIsTrustCentreOpen] = useState(false);
  const [trustCentreTab, setTrustCentreTab] = useState<TrustCentreTab>('how_it_works');
  const [trackingInitialRef, setTrackingInitialRef] = useState<string | undefined>(undefined);
  const [trackingInitialPin, setTrackingInitialPin] = useState<string | undefined>(undefined);
  const [activePortalModal, setActivePortalModal] = useState<'customer' | 'runner' | 'admin' | null>(null);
  const [isWorkspaceChoiceOpen, setIsWorkspaceChoiceOpen] = useState(false);
  const [isRunnerWorkspaceOpen, setIsRunnerWorkspaceOpen] = useState(false);
  const [isRunnerPreferencesOpen, setIsRunnerPreferencesOpen] = useState(false);
  const [runnerPortalInitialTab, setRunnerPortalInitialTab] = useState<'available' | 'my_tasks' | 'updates' | 'earnings'>('available');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authModalRole, setAuthModalRole] = useState<'customer' | 'runner'>('customer');
  const [postAuthTarget, setPostAuthTarget] = useState<PostAuthTarget>(null);
  const [activeDivision, setActiveDivision] = useState<'local' | 'online'>('local');
  const [isOnlineProviderApplyOpen, setIsOnlineProviderApplyOpen] = useState(false);
  const [selectedOnlineListing, setSelectedOnlineListing] = useState<OnlineServiceListing | null>(null);
  const [isOnlineDetailOpen, setIsOnlineDetailOpen] = useState(false);
  const [isAdminRoute, setIsAdminRoute] = useState(false);
  const [isKhomaModalOpen, setIsKhomaModalOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [initialRouteHandled, setInitialRouteHandled] = useState(false);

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
      if (
        canAccessCustomerWorkspace(accessParams) ||
        (isAuthenticated && !isPrototypeSession && profile?.role === 'customer' && !emailVerified)
      ) {
        setActivePortalModal('customer');
      } else if (!isAuthenticated) {
        setAuthModalMode('login');
        setAuthModalRole('customer');
        setPostAuthTarget('customer_workspace');
        setIsAuthModalOpen(true);
      }
    } else if (path === '/runner') {
      setInitialRouteHandled(true);
      if (
        canAccessRunnerWorkspace(accessParams) ||
        (isAuthenticated && !isPrototypeSession && profile?.role === 'runner' && !emailVerified)
      ) {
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

  if (isAdminRoute) {
    return (
      <AdminDashboardView
        onReturnToHome={() => {
          setIsAdminRoute(false);
          window.history.pushState({}, '', '/');
        }}
      />
    );
  }

  const handleOpenAuthModal = (
    mode: 'login' | 'register' = 'login',
    defaultRole: 'customer' | 'runner' = 'customer',
    nextTarget: PostAuthTarget = null
  ) => {
    setAuthModalMode(mode);
    setAuthModalRole(defaultRole);
    setPostAuthTarget(nextTarget);
    setIsAuthModalOpen(true);
  };

  const handleOpenHireModal = (category?: TaskCategory) => {
    if (category) {
      setSelectedCategory(category);
    }
    setIsHireModalOpen(true);
  };

  const handleOpenTracking = (referenceCode?: string, pin?: string) => {
    setTrackingInitialRef(referenceCode);
    setTrackingInitialPin(pin);
    setIsTrackingModalOpen(true);
  };

  const handleOpenTrustCentre = (tab: TrustCentreTab = 'how_it_works') => {
    setTrustCentreTab(tab);
    setIsTrustCentreOpen(true);
  };

  const handleProceedFromEstimator = (category: TaskCategory, _urgency: TaskUrgency) => {
    setSelectedCategory(category);
    setIsEstimatorModalOpen(false);
    setIsHireModalOpen(true);
  };

  const handleOpenRunnerWorkspace = () => {
    const accessParams = { user, profile, isAuthenticated, isPrototypeSession, emailVerified };
    if (!isAuthenticated || isPrototypeSession) {
      handleOpenAuthModal('login', 'runner', 'runner_workspace');
      return;
    }
    if (
      canAccessRunnerWorkspace(accessParams) ||
      (profile?.role === 'runner' && !emailVerified)
    ) {
      setIsRunnerWorkspaceOpen(true);
    } else {
      setIsWorkspaceChoiceOpen(true);
    }
  };

  const handleOpenPortalModal = (portal: 'customer' | 'runner' | 'admin') => {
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
      } else if (
        canAccessRunnerWorkspace(accessParams) ||
        (isAuthenticated && !isPrototypeSession && profile?.role === 'runner' && !emailVerified)
      ) {
        // Pending, unverified, or not-yet-approved runners land in their workspace / verification gate, never live dispatch
        setIsRunnerWorkspaceOpen(true);
      } else {
        handleOpenAuthModal('login', 'runner', 'runner_workspace');
      }
      return;
    }

    // Customer portal
    if (!isAuthenticated || isPrototypeSession) {
      handleOpenAuthModal('login', 'customer', 'customer_workspace');
      return;
    }
    setActivePortalModal('customer');
  };

  const handleOpenRunnerPortalFromWorkspace = (tab: 'available' | 'my_tasks' | 'updates' | 'earnings' = 'available') => {
    const accessParams = { user, profile, isAuthenticated, isPrototypeSession, emailVerified };
    if (canAccessRunnerDispatchPortal(accessParams)) {
      setRunnerPortalInitialTab(tab);
      setActivePortalModal('runner');
    } else {
      setIsRunnerWorkspaceOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900 selection:bg-emerald-500 selection:text-slate-950">
      {/* Primary Navigation */}
      <Navbar
        onOpenHireModal={() => handleOpenHireModal()}
        onOpenApplyModal={() => setIsApplyModalOpen(true)}
        onOpenEstimatorModal={() => setIsEstimatorModalOpen(true)}
        onOpenPortalModal={handleOpenPortalModal}
        onOpenRunnerWorkspace={handleOpenRunnerWorkspace}
        onOpenTrackModal={() => handleOpenTracking()}
        onOpenTrustCentre={(tab) => handleOpenTrustCentre(tab)}
        onOpenMyTuma={() => setIsWorkspaceChoiceOpen(true)}
        onOpenAuthModal={(mode, role) => handleOpenAuthModal(mode, role)}
        onOpenHowItWorks={() => setIsHowItWorksOpen(true)}
        onOpenOnlineServices={() => setActiveDivision('online')}
      />

      {statusBanner && (
        <div role="status" className="bg-emerald-700 text-white px-4 py-3 text-xs font-bold">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              aria-label="Dismiss notification"
              className="p-1 hover:bg-white/10 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Division Switcher Banner if in Online Mode */}
      {activeDivision === 'online' && (
        <div className="bg-slate-900 text-white px-4 py-3 border-b border-slate-800 flex items-center justify-between text-sm">
          <div className="max-w-7xl mx-auto flex items-center justify-between w-full px-4">
            <span className="flex items-center gap-2 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-400 animate-pulse"></span>
              Currently viewing: <strong className="text-purple-300">TUMA Online Services Marketplace</strong>
            </span>
            <button
              onClick={() => setActiveDivision('local')}
              className="text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-xl transition text-slate-200 font-semibold cursor-pointer"
            >
              Switch to Local Errands & Deliveries
            </button>
          </div>
        </div>
      )}

      {/* Main Landing Page Content */}
      <main className="flex-1 w-full">
        {activeDivision === 'online' ? (
          <Suspense fallback={<div className="py-24 text-center text-slate-500">Loading TUMA Online Services...</div>}>
            <OnlineServiceCatalogueView
              onOpenApplyModal={() => setIsOnlineProviderApplyOpen(true)}
              onSelectListing={(listing) => {
                setSelectedOnlineListing(listing);
                setIsOnlineDetailOpen(true);
              }}
            />
          </Suspense>
        ) : (
          <>
            {/* 1. Hero Section */}
            <HeroSection
              onOpenHireModal={handleOpenHireModal}
              onOpenApplyModal={() => setIsApplyModalOpen(true)}
              onOpenEstimatorModal={() => setIsEstimatorModalOpen(true)}
              onOpenTrackModal={() => handleOpenTracking()}
              onOpenHowItWorks={() => setIsHowItWorksOpen(true)}
            />

            {/* 2. Clear How TUMA Works Section */}
            <HowItWorksSection
              onOpenHireModal={() => handleOpenHireModal()}
              onOpenApplyModal={() => setIsApplyModalOpen(true)}
            />

            {/* 3. Errand Categories & Services Section */}
            <ServicesSection
              onSelectCategory={(cat) => handleOpenHireModal(cat)}
            />

            {/* 4. Why Tuma Section (Trust vs Informal Courier comparison) */}
            <WhyTumaSection />

            {/* 5. Safety & 4-Step Verification Protocol */}
            <SafetyVerificationSection
              onOpenTrustCentre={(tab) => handleOpenTrustCentre(tab)}
            />

            {/* 6. Malawi City Coverage (Lilongwe, Blantyre, Zomba, Mzuzu) */}
            <CoverageSection />

            {/* 7. Call-to-Action Section */}
            <CtaSection
              onOpenHireModal={() => handleOpenHireModal()}
              onOpenApplyModal={() => setIsApplyModalOpen(true)}
            />
          </>
        )}
      </main>

      {/* Footer */}
      <Footer
        onOpenHireModal={() => handleOpenHireModal()}
        onOpenApplyModal={() => setIsApplyModalOpen(true)}
        onOpenEstimatorModal={() => setIsEstimatorModalOpen(true)}
        onOpenPortalModal={handleOpenPortalModal}
        onOpenTrackModal={() => handleOpenTracking()}
        onOpenTrustCentre={(tab) => handleOpenTrustCentre(tab)}
        onOpenKhomaModal={() => setIsKhomaModalOpen(true)}
      />

      {/* Ask Tuma AI Assistant Widget */}
      <AskTumaAssistant />

      {/* Modals & Portals (Lazy loaded with Suspense to conserve mobile bandwidth) */}
      <Suspense fallback={null}>
        {isKhomaModalOpen && (
          <KhomaCreativesModal
            isOpen={isKhomaModalOpen}
            onClose={() => setIsKhomaModalOpen(false)}
          />
        )}
        {isHireModalOpen && (
          <HireRunnerModal
            isOpen={isHireModalOpen}
            onClose={() => setIsHireModalOpen(false)}
            initialCategory={selectedCategory}
            onOpenTracking={(refCode, pin) => handleOpenTracking(refCode, pin)}
            onRequestCustomerSignIn={(mode = 'login') => handleOpenAuthModal(mode, 'customer', 'hire_runner')}
          />
        )}

        {isTrackingModalOpen && (
          <CustomerTrackingModal
            isOpen={isTrackingModalOpen}
            onClose={() => {
              setIsTrackingModalOpen(false);
              setTrackingInitialRef(undefined);
              setTrackingInitialPin(undefined);
            }}
            initialReference={trackingInitialRef}
            initialPin={trackingInitialPin}
            onOpenHireModal={() => {
              setIsTrackingModalOpen(false);
              setIsHireModalOpen(true);
            }}
            onOpenAuthModal={(mode = 'login') => handleOpenAuthModal(mode, 'customer')}
          />
        )}

        {isApplyModalOpen && (
          <RunnerApplyModal
            isOpen={isApplyModalOpen}
            onClose={() => setIsApplyModalOpen(false)}
            onRequestRunnerSignIn={() => handleOpenAuthModal('register', 'runner', 'runner_apply')}
          />
        )}

        {isEstimatorModalOpen && (
          <EstimateCalculatorModal
            isOpen={isEstimatorModalOpen}
            onClose={() => setIsEstimatorModalOpen(false)}
            onProceedToHire={handleProceedFromEstimator}
          />
        )}

        {isTrustCentreOpen && (
          <TrustCentreModal
            isOpen={isTrustCentreOpen}
            onClose={() => setIsTrustCentreOpen(false)}
            initialTab={trustCentreTab}
            onOpenHireModal={() => handleOpenHireModal()}
            onOpenApplyModal={() => setIsApplyModalOpen(true)}
          />
        )}

        {activePortalModal === 'customer' && (
          <CustomerPortalModal
            isOpen={activePortalModal === 'customer'}
            onClose={() => setActivePortalModal(null)}
            onOpenHireModal={() => {
              setActivePortalModal(null);
              setIsHireModalOpen(true);
            }}
            onOpenTrackModal={(ref) => {
              setActivePortalModal(null);
              handleOpenTracking(ref);
            }}
            onOpenAuthModal={(mode) => handleOpenAuthModal(mode, 'customer', 'customer_workspace')}
          />
        )}

        {isRunnerWorkspaceOpen && (
          <RunnerWorkspaceModal
            isOpen={isRunnerWorkspaceOpen}
            onClose={() => setIsRunnerWorkspaceOpen(false)}
            onOpenRunnerPortal={handleOpenRunnerPortalFromWorkspace}
            onOpenPreferencesModal={() => setIsRunnerPreferencesOpen(true)}
            onOpenApplyModal={() => {
              setIsRunnerWorkspaceOpen(false);
              setIsApplyModalOpen(true);
            }}
            onOpenAuthModal={(mode, role) => handleOpenAuthModal(mode, role || 'runner', 'runner_workspace')}
          />
        )}

        {isRunnerPreferencesOpen && (
          <RunnerPreferencesModal
            isOpen={isRunnerPreferencesOpen}
            onClose={() => setIsRunnerPreferencesOpen(false)}
          />
        )}

        {isWorkspaceChoiceOpen && (
          <WorkspaceChoiceModal
            isOpen={isWorkspaceChoiceOpen}
            onClose={() => setIsWorkspaceChoiceOpen(false)}
            onSelectCustomer={() => setActivePortalModal('customer')}
            onSelectRunner={() => setIsRunnerWorkspaceOpen(true)}
            onOpenHireModal={() => handleOpenHireModal()}
            onOpenApplyModal={() => setIsApplyModalOpen(true)}
            onOpenAuthModal={(mode) => handleOpenAuthModal(mode)}
          />
        )}

        {activePortalModal === 'runner' && (
          <RunnerPortalModal
            isOpen={activePortalModal === 'runner'}
            onClose={() => setActivePortalModal(null)}
            initialTab={runnerPortalInitialTab}
            onOpenApplyModal={() => {
              setActivePortalModal(null);
              setIsApplyModalOpen(true);
            }}
          />
        )}

        {activePortalModal === 'admin' && (
          <AdminPortalModal
            isOpen={activePortalModal === 'admin'}
            onClose={() => setActivePortalModal(null)}
          />
        )}

        {isAuthModalOpen && (
          <AuthModal
            isOpen={isAuthModalOpen}
            onClose={() => {
              setIsAuthModalOpen(false);
              setPostAuthTarget(null);
            }}
            initialMode={authModalMode}
            defaultRole={authModalRole}
            onSuccess={(signedInProfile?: UserProfile) => {
              setIsAuthModalOpen(false);
              const next = postAuthTarget;
              setPostAuthTarget(null);

              if (
                isActiveOpsAdminProfile(signedInProfile) &&
                !isApplyModalOpen &&
                !isHireModalOpen &&
                !isOnlineProviderApplyOpen &&
                activePortalModal === null
              ) {
                window.history.pushState({}, '', '/admin');
                setIsAdminRoute(true);
                return;
              }

              if (next === 'hire_runner') {
                setIsHireModalOpen(true);
              } else if (next === 'online_provider_apply') {
                setIsOnlineProviderApplyOpen(true);
              } else if (next === 'online_service_detail') {
                setIsOnlineDetailOpen(true);
              } else if (next === 'runner_apply') {
                setIsApplyModalOpen(true);
              } else if (next === 'runner_workspace' && signedInProfile?.role === 'runner') {
                setIsRunnerWorkspaceOpen(true);
              } else if (next === 'customer_workspace' && signedInProfile?.role === 'customer') {
                setActivePortalModal('customer');
              }
            }}
          />
        )}

        {isHowItWorksOpen && (
          <HowItWorksView
            isOpen={isHowItWorksOpen}
            onClose={() => setIsHowItWorksOpen(false)}
            onOpenHireModal={(cat) => handleOpenHireModal(cat)}
            onOpenApplyModal={() => setIsApplyModalOpen(true)}
          />
        )}

        {isOnlineProviderApplyOpen && (
          <OnlineProviderApplyModal
            isOpen={isOnlineProviderApplyOpen}
            onClose={() => setIsOnlineProviderApplyOpen(false)}
            onRequestSignIn={(mode = 'login') =>
              handleOpenAuthModal(mode, 'customer', 'online_provider_apply')
            }
            onSuccess={() => {
              setStatusBanner('Online service provider application submitted for TUMA review.');
            }}
          />
        )}

        {isOnlineDetailOpen && selectedOnlineListing && (
          <OnlineServiceDetailModal
            listing={selectedOnlineListing}
            isOpen={isOnlineDetailOpen}
            onClose={() => {
              setIsOnlineDetailOpen(false);
              setSelectedOnlineListing(null);
            }}
            onRequestSignIn={(mode = 'login') =>
              handleOpenAuthModal(mode, 'customer', 'online_service_detail')
            }
            onProjectSubmitted={(title) => {
              setStatusBanner(`Project request submitted for "${title}". Our operations team and provider will follow up.`);
            }}
          />
        )}
      </Suspense>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
