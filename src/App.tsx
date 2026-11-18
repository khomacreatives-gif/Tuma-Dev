import React, { useState, useEffect, Suspense, lazy } from 'react';
import { AuthProvider } from './context/AuthContext';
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
import { TaskCategory, TaskUrgency, Task, OnlineServiceListing } from './types';
import { AdminDashboardView } from './components/views/AdminDashboardView';
import { AskTumaAssistant } from './components/common/AskTumaAssistant';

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

export function App() {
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
  const [activeDivision, setActiveDivision] = useState<'local' | 'online'>('local');
  const [isOnlineProviderApplyOpen, setIsOnlineProviderApplyOpen] = useState(false);
  const [selectedOnlineListing, setSelectedOnlineListing] = useState<OnlineServiceListing | null>(null);
  const [isOnlineDetailOpen, setIsOnlineDetailOpen] = useState(false);
  const [isAdminRoute, setIsAdminRoute] = useState(false);
  const [isKhomaModalOpen, setIsKhomaModalOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      if (path === '/login_admin' || path === '/admin') {
        setIsAdminRoute(true);
      }
    }
  }, []);

  if (isAdminRoute) {
    return (
      <AuthProvider>
        <AdminDashboardView onReturnToHome={() => {
          setIsAdminRoute(false);
          window.history.pushState({}, '', '/');
        }} />
      </AuthProvider>
    );
  }

  const handleOpenAuthModal = (mode: 'login' | 'register' = 'login', defaultRole: 'customer' | 'runner' = 'customer') => {
    setAuthModalMode(mode);
    setAuthModalRole(defaultRole);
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

  const handleProceedFromEstimator = (category: TaskCategory, urgency: TaskUrgency) => {
    setSelectedCategory(category);
    setIsEstimatorModalOpen(false);
    setIsHireModalOpen(true);
  };

  const handleOpenRunnerDemo = (tab: 'available' | 'my_tasks' | 'updates' | 'earnings' = 'available') => {
    setRunnerPortalInitialTab(tab);
    setActivePortalModal('runner');
  };

  return (
    <AuthProvider>
      <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900 selection:bg-emerald-500 selection:text-slate-950">
        {/* Primary Navigation */}
      <Navbar
        onOpenHireModal={() => handleOpenHireModal()}
        onOpenApplyModal={() => setIsApplyModalOpen(true)}
        onOpenEstimatorModal={() => setIsEstimatorModalOpen(true)}
        onOpenPortalModal={(portal) => setActivePortalModal(portal)}
        onOpenRunnerDemo={() => handleOpenRunnerDemo('available')}
        onOpenTrackModal={() => handleOpenTracking()}
        onOpenTrustCentre={(tab) => handleOpenTrustCentre(tab)}
        onOpenMyTuma={() => setIsWorkspaceChoiceOpen(true)}
        onOpenAuthModal={(mode, role) => handleOpenAuthModal(mode, role)}
        onOpenHowItWorks={() => setIsHowItWorksOpen(true)}
        onOpenOnlineServices={() => setActiveDivision('online')}
      />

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
              onOpenRunnerDemo={() => setActivePortalModal('runner')}
              onOpenTrackModal={() => handleOpenTracking()}
              onOpenHowItWorks={() => setIsHowItWorksOpen(true)}
            />

            {/* 2. Clear How TUMA Works Section */}
            <HowItWorksSection
              onOpenHireModal={() => handleOpenHireModal()}
              onOpenApplyModal={() => setIsApplyModalOpen(true)}
              onOpenRunnerDemo={() => setActivePortalModal('runner')}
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
              onOpenRunnerDemo={() => setActivePortalModal('runner')}
            />
          </>
        )}
      </main>

      {/* Footer */}
      <Footer
        onOpenHireModal={() => handleOpenHireModal()}
        onOpenApplyModal={() => setIsApplyModalOpen(true)}
        onOpenEstimatorModal={() => setIsEstimatorModalOpen(true)}
        onOpenPortalModal={(portal) => setActivePortalModal(portal)}
        onOpenRunnerDemo={() => setActivePortalModal('runner')}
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
          />
        )}

        {isApplyModalOpen && (
          <RunnerApplyModal
            isOpen={isApplyModalOpen}
            onClose={() => setIsApplyModalOpen(false)}
            onRequestRunnerSignIn={() => handleOpenAuthModal('register', 'runner')}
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

        {/* Future Architectural Portal Previews & Workspace Prototypes */}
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
            onSwitchToRunnerWorkspace={() => {
              setActivePortalModal(null);
              setIsRunnerWorkspaceOpen(true);
            }}
            onOpenAuthModal={(mode) => handleOpenAuthModal(mode, 'customer')}
          />
        )}

        {isRunnerWorkspaceOpen && (
          <RunnerWorkspaceModal
            isOpen={isRunnerWorkspaceOpen}
            onClose={() => setIsRunnerWorkspaceOpen(false)}
            onOpenRunnerDemo={(tab) => {
              setIsRunnerWorkspaceOpen(false);
              handleOpenRunnerDemo(tab);
            }}
            onOpenPreferencesModal={() => setIsRunnerPreferencesOpen(true)}
            onSwitchToCustomerWorkspace={() => {
              setIsRunnerWorkspaceOpen(false);
              setActivePortalModal('customer');
            }}
            onOpenAuthModal={(mode, role) => handleOpenAuthModal(mode, role || 'runner')}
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
            onClose={() => setIsAuthModalOpen(false)}
            initialMode={authModalMode}
            defaultRole={authModalRole}
            onSuccess={() => {
              setIsAuthModalOpen(false);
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
            onSuccess={() => {
              alert('Online provider application submitted successfully!');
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
          />
        )}
      </Suspense>
      </div>
    </AuthProvider>
  );
}

export default App;
