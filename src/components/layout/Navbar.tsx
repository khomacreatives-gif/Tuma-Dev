import React, { useState, useEffect } from 'react';
import { 
  Menu, 
  X, 
  PlusCircle, 
  UserCheck, 
  Calculator, 
  Layers, 
  ShieldCheck, 
  MapPin, 
  ChevronRight, 
  ChevronDown, 
  Sparkles, 
  Search, 
  Compass, 
  User,
  LogIn,
  LogOut,
  Briefcase
} from 'lucide-react';
import { TumaLogo } from '../brand/TumaLogo';
import { BRAND } from '../../data/tumaData';
import { TrustCentreTab } from '../modals/TrustCentreModal';
import { RestrictedAccessModal } from '../modals/RestrictedAccessModal';
import { useAuth } from '../../context/AuthContext';
import { isActiveOpsAdminProfile } from '../../lib/opsAuthorization';
import { isApprovedActiveRunner } from '../../lib/workspaceAccess';

interface NavbarProps {
  onOpenHireModal: () => void;
  onOpenApplyModal: () => void;
  onOpenEstimatorModal: () => void;
  onOpenPortalModal: (portal: 'customer' | 'runner' | 'admin') => void;
  onOpenRunnerWorkspace?: () => void;
  onOpenTrackModal?: () => void;
  onOpenTrustCentre?: (tab?: TrustCentreTab) => void;
  onOpenMyTuma?: () => void;
  onOpenAuthModal?: (mode?: 'login' | 'register', defaultRole?: 'customer' | 'runner') => void;
  onOpenHowItWorks?: () => void;
  onOpenOnlineServices?: () => void;
}

export function Navbar({
  onOpenHireModal,
  onOpenApplyModal,
  onOpenEstimatorModal,
  onOpenPortalModal,
  onOpenRunnerWorkspace,
  onOpenTrackModal,
  onOpenTrustCentre,
  onOpenMyTuma,
  onOpenAuthModal,
  onOpenHowItWorks,
  onOpenOnlineServices,
}: NavbarProps) {
  const { user, profile, isAuthenticated, isPrototypeSession, signOut } = useAuth();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isExploreDropdownOpen, setIsExploreDropdownOpen] = useState(false);
  const [restrictedModalTarget, setRestrictedModalTarget] = useState<'admin' | 'runner' | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToSection = (id: string) => {
    setIsMobileMenuOpen(false);
    setIsExploreDropdownOpen(false);
    const element = document.getElementById(id);
    if (element) {
      const yOffset = -80;
      const y = element.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-all duration-200 ${
        isScrolled
          ? 'bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs'
          : 'bg-white border-b border-slate-100'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20">
          {/* Brand Logo */}
          <a
            href="#"
            className="flex items-center group cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-xl py-1"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="TUMA home"
          >
            <TumaLogo size="md" variant="horizontal" showParent={true} />
          </a>

          {/* Desktop Navigation Links (Clean: How It Works, Services, Track a Task, Become a Runner) */}
          <nav className="hidden lg:flex items-center space-x-7" aria-label="Desktop Navigation">
            <button
              onClick={() => onOpenHowItWorks ? onOpenHowItWorks() : scrollToSection('how-it-works')}
              className="text-sm font-semibold text-slate-600 hover:text-emerald-700 transition-colors cursor-pointer py-1"
            >
              How It Works
            </button>
            <button
              onClick={() => scrollToSection('services')}
              className="text-sm font-semibold text-slate-600 hover:text-emerald-700 transition-colors cursor-pointer py-1"
            >
              Services
            </button>
            {onOpenOnlineServices && (
              <button
                onClick={onOpenOnlineServices}
                className="text-sm font-semibold text-purple-700 hover:text-purple-900 transition-colors cursor-pointer flex items-center space-x-1.5 py-1 bg-purple-50 hover:bg-purple-100 px-3 py-1.5 rounded-xl border border-purple-200 shadow-2xs"
              >
                <Briefcase className="w-3.5 h-3.5 text-purple-600 inline" />
                <span>Online Services</span>
              </button>
            )}
            {onOpenTrackModal && (
              <button
                onClick={onOpenTrackModal}
                className="text-sm font-semibold text-slate-600 hover:text-emerald-700 transition-colors cursor-pointer flex items-center space-x-1.5 py-1"
              >
                <Search className="w-3.5 h-3.5 text-emerald-600 inline" />
                <span>Track a Task</span>
              </button>
            )}
            <button
              onClick={onOpenApplyModal}
              className="text-sm font-medium text-slate-500 hover:text-emerald-700 transition-colors cursor-pointer flex items-center space-x-1.5 py-1"
            >
              <UserCheck className="w-3.5 h-3.5 text-emerald-600/80 inline" />
              <span>Become a Runner</span>
            </button>

            {/* Concise Tools & Portals Dropdown for Administrative / Advanced Access */}
            <div className="relative">
              <button
                onClick={() => setIsExploreDropdownOpen(!isExploreDropdownOpen)}
                aria-expanded={isExploreDropdownOpen}
                aria-haspopup="true"
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer flex items-center space-x-1 px-2.5 py-1.5 rounded-lg hover:bg-slate-100"
              >
                <span>More</span>
                <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform ${isExploreDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {isExploreDropdownOpen && (
                <div 
                  className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-2xl shadow-xl p-2 z-50 animate-in fade-in zoom-in-95 duration-100"
                  onMouseLeave={() => setIsExploreDropdownOpen(false)}
                >
                  <button
                    onClick={() => {
                      setIsExploreDropdownOpen(false);
                      onOpenEstimatorModal();
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg flex items-center space-x-2 cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Fare Calculator (MWK)</span>
                  </button>
                  {onOpenTrustCentre && (
                    <button
                      onClick={() => {
                        setIsExploreDropdownOpen(false);
                        onOpenTrustCentre('how_it_works');
                      }}
                      className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg flex items-center space-x-2 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Trust Centre</span>
                    </button>
                  )}
                  {isAuthenticated && !isPrototypeSession && isActiveOpsAdminProfile(profile) && (
                    <>
                      <div className="my-1 border-t border-slate-100" />
                      <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Operations
                      </div>
                      <button
                        onClick={() => {
                          setIsExploreDropdownOpen(false);
                          onOpenPortalModal('admin');
                        }}
                        className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg flex items-center justify-between cursor-pointer"
                      >
                        <span>Operations Console</span>
                        <span className="text-[10px] bg-slate-100 text-slate-600 px-1 py-0.5 rounded font-mono">Admin</span>
                      </button>
                    </>
                  )}
                  {isAuthenticated && !isPrototypeSession && profile?.role === 'runner' && onOpenRunnerWorkspace && (
                    <>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        onClick={() => {
                          setIsExploreDropdownOpen(false);
                          if (isApprovedActiveRunner(profile)) {
                            onOpenRunnerWorkspace();
                          } else {
                            setRestrictedModalTarget('runner');
                          }
                        }}
                        className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg flex items-center justify-between cursor-pointer"
                      >
                        <span>Runner Workspace</span>
                        <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1 py-0.5 rounded font-mono">Runner</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </nav>

          {/* Right Action Controls (Auth Button + Hire a Runner CTA) */}
          <div className="hidden md:flex items-center space-x-3">
            {isAuthenticated && !isPrototypeSession ? (
              <button
                onClick={() => onOpenMyTuma ? onOpenMyTuma() : onOpenPortalModal(profile?.role === 'runner' ? 'runner' : 'customer')}
                className="px-3.5 py-2 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 active:bg-slate-200 rounded-xl transition-all flex items-center space-x-2 cursor-pointer border border-slate-200"
                title="Open your account workspace"
              >
                <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-bold">
                  {(profile?.fullName?.[0] || user?.displayName?.[0] || user?.email?.[0] || 'U').toUpperCase()}
                </div>
                <span className="font-bold text-slate-800 max-w-[120px] truncate">
                  {profile?.fullName?.split(' ')[0] || user?.displayName?.split(' ')[0] || 'Account'}
                </span>
                {profile?.role && (
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-mono font-bold capitalize">
                    {profile.role.replace(/_/g, ' ')}
                  </span>
                )}
              </button>
            ) : onOpenAuthModal ? (
              <button
                onClick={() => onOpenAuthModal('login')}
                className="px-3.5 py-2 min-h-[44px] text-xs font-semibold text-slate-700 hover:text-emerald-700 hover:bg-slate-100 rounded-xl transition-all flex items-center space-x-1.5 cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-emerald-600" />
                <span>Sign In</span>
              </button>
            ) : null}

            <button
              id="nav-hire-runner-btn"
              onClick={onOpenHireModal}
              className="px-5 py-2.5 min-h-[44px] text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-xl shadow-xs transition-all flex items-center space-x-2 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Hire a Runner</span>
            </button>
          </div>

          {/* Mobile Menu Toggle & Compact Primary Action */}
          <div className="flex md:hidden items-center space-x-2">
            <button
              onClick={onOpenHireModal}
              className="px-3 py-2 min-h-[40px] text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-xl flex items-center space-x-1 shadow-xs"
              aria-label="Hire a Runner"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Hire</span>
            </button>
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-2.5 min-h-[44px] min-w-[44px] text-slate-700 hover:text-slate-900 active:bg-slate-100 rounded-xl border border-slate-200 flex items-center justify-center"
              aria-label="Toggle Navigation Menu"
              aria-expanded={isMobileMenuOpen}
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu Drawer (Simplified, Clean, Accessible) */}
      {isMobileMenuOpen && (
        <div 
          className="md:hidden bg-white border-b border-slate-200 px-4 pt-3 pb-6 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto animate-in slide-in-from-top-2 duration-150"
          role="dialog"
          aria-label="Mobile Navigation"
        >
          {/* Main Public Navigation Links */}
          <div className="space-y-1 font-semibold text-sm text-slate-800">
            <button
              onClick={() => {
                setIsMobileMenuOpen(false);
                if (onOpenHowItWorks) {
                  onOpenHowItWorks();
                } else {
                  scrollToSection('how-it-works');
                }
              }}
              className="w-full text-left min-h-[44px] py-2.5 px-3 rounded-xl hover:bg-slate-50 active:bg-slate-100 flex items-center justify-between"
            >
              <span>How It Works</span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
            <button
              onClick={() => scrollToSection('services')}
              className="w-full text-left min-h-[44px] py-2.5 px-3 rounded-xl hover:bg-slate-50 active:bg-slate-100 flex items-center justify-between"
            >
              <span>Services</span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
            {onOpenOnlineServices && (
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  onOpenOnlineServices();
                }}
                className="w-full text-left min-h-[44px] py-2.5 px-3 rounded-xl hover:bg-purple-50 active:bg-purple-100 flex items-center justify-between text-purple-800 font-bold bg-purple-50/60 border border-purple-200"
              >
                <div className="flex items-center space-x-2">
                  <Briefcase className="w-4 h-4 text-purple-600" />
                  <span>Online Services</span>
                </div>
                <ChevronRight className="w-4 h-4 text-purple-400" />
              </button>
            )}
            {onOpenTrackModal && (
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  onOpenTrackModal();
                }}
                className="w-full text-left min-h-[44px] py-2.5 px-3 rounded-xl hover:bg-slate-50 active:bg-slate-100 flex items-center justify-between"
              >
                <div className="flex items-center space-x-2">
                  <Search className="w-4 h-4 text-emerald-600" />
                  <span>Track a Task</span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
            )}
            <button
              onClick={() => {
                setIsMobileMenuOpen(false);
                onOpenApplyModal();
              }}
              className="w-full text-left min-h-[44px] py-2.5 px-3 rounded-xl hover:bg-slate-50 active:bg-slate-100 flex items-center justify-between"
            >
              <div className="flex items-center space-x-2">
                <UserCheck className="w-4 h-4 text-emerald-600" />
                <span>Become a Runner</span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>

          {/* Account / Workspaces Section */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            {isAuthenticated && !isPrototypeSession ? (
              <>
                <button
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    if (onOpenMyTuma) {
                      onOpenMyTuma();
                    } else {
                      onOpenPortalModal(profile?.role === 'runner' ? 'runner' : 'customer');
                    }
                  }}
                  className="w-full min-h-[44px] p-3 text-xs font-bold text-slate-900 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 rounded-xl text-left flex items-center justify-between"
                >
                  <div className="flex items-center space-x-2.5">
                    <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold">
                      {(profile?.fullName?.[0] || user?.displayName?.[0] || user?.email?.[0] || 'U').toUpperCase()}
                    </div>
                    <div>
                      <div className="font-extrabold text-slate-900">
                        {profile?.fullName || user?.displayName || 'My Account'}
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {profile?.role ? `${profile.role.replace(/_/g, ' ').toUpperCase()} Workspace` : 'Authenticated'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>

                <button
                  onClick={async () => {
                    setIsMobileMenuOpen(false);
                    try {
                      await signOut();
                    } catch (err) {
                      console.error('Logout error:', err);
                    }
                  }}
                  className="w-full min-h-[40px] px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl flex items-center justify-center space-x-1.5"
                >
                  <LogOut className="w-4 h-4 text-rose-600" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : onOpenAuthModal ? (
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  onOpenAuthModal('login');
                }}
                className="w-full min-h-[44px] p-3 text-xs font-bold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl flex items-center justify-center space-x-2"
              >
                <LogIn className="w-4 h-4 text-emerald-600" />
                <span>Sign In / Register</span>
              </button>
            ) : null}

            {/* Primary Action Button in Mobile Drawer */}
            <button
              onClick={() => {
                setIsMobileMenuOpen(false);
                onOpenHireModal();
              }}
              className="w-full min-h-[46px] p-3 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-xl flex items-center justify-center space-x-2 shadow-xs"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Request a Runner</span>
            </button>

            {/* Discreet Secondary Links for Mobile */}
            <div className="pt-2 flex items-center justify-center space-x-3 text-[11px] text-slate-500">
              {isAuthenticated && !isPrototypeSession && isActiveOpsAdminProfile(profile) && (
                <>
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      onOpenPortalModal('admin');
                    }}
                    className="hover:text-emerald-700 underline cursor-pointer"
                  >
                    Operations Console
                  </button>
                  <span>•</span>
                </>
              )}
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  onOpenEstimatorModal();
                }}
                className="hover:text-emerald-700 underline cursor-pointer"
              >
                Fare Calculator
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restricted Access Security Modal */}
      <RestrictedAccessModal
        isOpen={Boolean(restrictedModalTarget)}
        onClose={() => setRestrictedModalTarget(null)}
        targetPortal={restrictedModalTarget || 'admin'}
        onOpenAuthModal={onOpenAuthModal}
      />
    </header>
  );
}
