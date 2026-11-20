import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  UserCheck, 
  ShieldCheck, 
  MapPin, 
  Bike, 
  Car, 
  Footprints, 
  Bus, 
  FileText, 
  CheckCircle2, 
  ArrowRight, 
  ArrowLeft,
  ShoppingBag,
  Package,
  HeartPulse,
  Clock,
  Phone,
  Mail,
  Check,
  AlertCircle,
  Award,
  LogOut,
  Loader2
} from 'lucide-react';
import { MALAWI_CITIES } from '../../data/tumaData';
import { 
  MalawiCity, 
  RunnerTransportOption, 
  RunnerAvailabilityOption, 
  RunnerLanguageOption, 
  RunnerApplication,
  DiditSession
} from '../../types';
import { VerificationService, RunnerVerificationStatus } from '../../services/verification.service';
import { RunnerVerificationStatusCard } from '../runner/RunnerVerificationStatusCard';
import { TumaDraftStorage } from '../../data/tumaDraftStorage';
import { useAuth } from '../../context/AuthContext';
import { EmailVerificationRequiredCard } from '../auth/EmailVerificationRequiredCard';

interface RunnerApplyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRequestRunnerSignIn: () => void;
}

const TASK_CATEGORIES_OPTIONS = [
  {
    id: 'Shopping & Groceries',
    title: 'Shopping & Groceries',
    desc: 'Local markets, supermarkets & fresh produce errands',
    icon: ShoppingBag,
  },
  {
    id: 'Pickups & Deliveries',
    title: 'Pickups & Deliveries',
    desc: 'Point-to-point parcels, gifts & bus terminal drops',
    icon: Package,
  },
  {
    id: 'Pharmacy',
    title: 'Pharmacy',
    desc: 'Medication refills & essential health supplies',
    icon: HeartPulse,
  },
  {
    id: 'Documents & Office',
    title: 'Documents & Office',
    desc: 'Contracts, corporate forms & tender dispatches',
    icon: FileText,
  },
  {
    id: 'Queue Standing',
    title: 'Queue Standing',
    desc: 'Holding spots at MRA, Immigration, banks & ESCOM',
    icon: Clock,
  },
  {
    id: 'Personal Errands',
    title: 'Personal Errands',
    desc: 'Dry cleaner runs, utility payments & custom requests',
    icon: UserCheck,
  },
];

const TRANSPORT_OPTIONS: { id: RunnerTransportOption; title: string; desc: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'Walking', title: 'Walking', desc: 'On foot for local suburb & market runs', icon: Footprints },
  { id: 'Bicycle', title: 'Bicycle', desc: 'Eco-friendly local area dispatches', icon: Bike },
  { id: 'Motorbike', title: 'Motorbike (Kabaza)', desc: 'High demand for swift cross-town errands', icon: Bike },
  { id: 'Car', title: 'Car / Vehicle', desc: 'Suitable for larger packages & office runs', icon: Car },
  { id: 'Public transport', title: 'Public transport', desc: 'Minibus & shared transit navigation', icon: Bus },
];

const AVAILABILITY_OPTIONS: RunnerAvailabilityOption[] = [
  'Weekdays',
  'Evenings',
  'Weekends',
  'Flexible',
];

export function RunnerApplyModal({ isOpen, onClose, onRequestRunnerSignIn }: RunnerApplyModalProps) {
  const { user, profile, isAuthenticated, isPrototypeSession, emailVerified, signOut } = useAuth();
  // Flow State: 0 = Intro, 1 = Personal Details, 2 = Runner Profile, 3 = Safety & Verification, 4 = Review, 5 = Success
  const [currentStep, setCurrentStep] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);
  const [validationError, setValidationError] = useState<string>('');
  const [submissionError, setSubmissionError] = useState<string>('');
  const [verificationError, setVerificationError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStartingVerification, setIsStartingVerification] = useState(false);
  const [isCheckingExistingStatus, setIsCheckingExistingStatus] = useState(false);
  const [existingVerificationStatus, setExistingVerificationStatus] = useState<RunnerVerificationStatus | null>(null);

  // Step 1: Personal details
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState<MalawiCity>('Lilongwe');
  const [homeArea, setHomeArea] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<RunnerLanguageOption>('Both');

  // Step 2: Runner profile
  const [selectedTaskTypes, setSelectedTaskTypes] = useState<string[]>([
    'Shopping & Groceries',
    'Pickups & Deliveries',
  ]);
  const [transportMethod, setTransportMethod] = useState<RunnerTransportOption>('Motorbike');
  const [availability, setAvailability] = useState<RunnerAvailabilityOption>('Flexible');
  const [experienceMotivation, setExperienceMotivation] = useState('');

  // Step 3: Safety and verification
  const [confirmedAccurate, setConfirmedAccurate] = useState(false);
  const [understandsNoGuarantee, setUnderstandsNoGuarantee] = useState(false);
  const [identityVerificationConsent, setIdentityVerificationConsent] = useState(false);

  // Success state
  const [submittedApp, setSubmittedApp] = useState<RunnerApplication | null>(null);
  const [diditSession, setDiditSession] = useState<DiditSession | null>(null);
  const awaitingRunnerAuthRef = useRef(false);
  const draftHydratedRef = useRef(false);

  const requiresEmailVerification = Boolean(
    isAuthenticated && !isPrototypeSession && profile?.role === 'runner' && !emailVerified
  );
  const canSubmitApplication = Boolean(
    isAuthenticated && !isPrototypeSession && emailVerified && profile?.role === 'runner'
  );
  const hasRoleMismatch = isAuthenticated && !isPrototypeSession && Boolean(profile?.role) && profile?.role !== 'runner';

  // Restore saved draft when modal opens
  useEffect(() => {
    if (!isOpen) {
      draftHydratedRef.current = false;
      return;
    }
    if (draftHydratedRef.current) return;
    draftHydratedRef.current = true;

    const draft = TumaDraftStorage.getRunnerApplicationDraft();
    if (draft) {
      if (draft.fullName) setFullName(draft.fullName);
      if (draft.phone) setPhone(draft.phone);
      if (draft.email) setEmail(draft.email);
      if (draft.city) setCity(draft.city);
      if (draft.homeArea) setHomeArea(draft.homeArea);
      if (draft.preferredLanguage) setPreferredLanguage(draft.preferredLanguage);
      if (Array.isArray(draft.selectedTaskTypes) && draft.selectedTaskTypes.length > 0) {
        setSelectedTaskTypes(draft.selectedTaskTypes);
      }
      if (draft.transportMethod) setTransportMethod(draft.transportMethod);
      if (draft.availability) setAvailability(draft.availability);
      if (draft.experienceMotivation) setExperienceMotivation(draft.experienceMotivation);
      setConfirmedAccurate(Boolean(draft.confirmedAccurate));
      setUnderstandsNoGuarantee(Boolean(draft.understandsNoGuarantee));
      setIdentityVerificationConsent(Boolean(draft.identityVerificationConsent));
      if (canSubmitApplication && draft.step >= 1 && draft.step <= 4) {
        setCurrentStep(draft.step);
      }
    }
  }, [isOpen, canSubmitApplication]);

  // Persist draft across auth switches while editing Steps 1..4
  useEffect(() => {
    if (!isOpen || currentStep === 5 || !draftHydratedRef.current) return;
    TumaDraftStorage.saveRunnerApplicationDraft({
      step: currentStep,
      fullName,
      phone,
      email,
      city,
      homeArea,
      preferredLanguage,
      selectedTaskTypes,
      transportMethod,
      availability,
      experienceMotivation,
      confirmedAccurate,
      understandsNoGuarantee,
      identityVerificationConsent,
    });
  }, [
    isOpen,
    currentStep,
    fullName,
    phone,
    email,
    city,
    homeArea,
    preferredLanguage,
    selectedTaskTypes,
    transportMethod,
    availability,
    experienceMotivation,
    confirmedAccurate,
    understandsNoGuarantee,
    identityVerificationConsent,
  ]);

  // Auto-prefill profile details and auto-advance from Step 0 once authenticated as a Runner
  useEffect(() => {
    if (!isOpen || !canSubmitApplication) return;

    if (!fullName && (profile?.fullName || user?.displayName)) {
      setFullName(profile?.fullName || user?.displayName || '');
    }
    if (!phone && profile?.phoneNumber) {
      setPhone(profile.phoneNumber);
    }
    if (!email && (profile?.email || user?.email)) {
      setEmail(profile?.email || user?.email || '');
    }
    if (!homeArea && profile?.preferredArea) {
      setHomeArea(profile.preferredArea);
    }

    let cancelled = false;
    setIsCheckingExistingStatus(true);
    VerificationService.getRunnerVerificationStatus()
      .then((status) => {
        if (cancelled) return;
        setExistingVerificationStatus(status);
        const hasSubmittedApp = Boolean(status.applicationStatus);
        if (!hasSubmittedApp && currentStep === 0 && awaitingRunnerAuthRef.current) {
          awaitingRunnerAuthRef.current = false;
          const draft = TumaDraftStorage.getRunnerApplicationDraft();
          setCurrentStep(draft && draft.step >= 1 && draft.step <= 4 ? draft.step : 1);
        } else if (hasSubmittedApp) {
          awaitingRunnerAuthRef.current = false;
        }
      })
      .catch(() => {
        if (cancelled) return;
        setExistingVerificationStatus(null);
        if (currentStep === 0 && awaitingRunnerAuthRef.current) {
          awaitingRunnerAuthRef.current = false;
          setCurrentStep(1);
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingExistingStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, canSubmitApplication, profile?.uid]);

  const toggleTaskType = (typeTitle: string) => {
    if (selectedTaskTypes.includes(typeTitle)) {
      if (selectedTaskTypes.length === 1) {
        setValidationError('Please select at least one task category you would like to help with.');
        return;
      }
      setSelectedTaskTypes(selectedTaskTypes.filter((t) => t !== typeTitle));
    } else {
      setSelectedTaskTypes([...selectedTaskTypes, typeTitle]);
      setValidationError('');
    }
  };

  const handleValidateStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setValidationError('Please enter your full name as shown on your legal ID.');
      return;
    }
    if (!phone.trim()) {
      setValidationError('Please enter your Malawi phone number (+265).');
      return;
    }
    if (!homeArea.trim()) {
      setValidationError('Please enter your residential area or neighbourhood.');
      return;
    }
    setValidationError('');
    setCurrentStep(2);
  };

  const handleValidateStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedTaskTypes.length === 0) {
      setValidationError('Please select at least one task category you would like to help with.');
      return;
    }
    setValidationError('');
    setCurrentStep(3);
  };

  const handleValidateStep3 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmedAccurate) {
      setValidationError('Please confirm that the information you provided is accurate.');
      return;
    }
    if (!understandsNoGuarantee) {
      setValidationError('Please acknowledge that submitting an application does not guarantee approval.');
      return;
    }
    if (!identityVerificationConsent) {
      setValidationError('Please confirm that you agree to complete identity verification with Didit.');
      return;
    }

    setValidationError('');
    setCurrentStep(4);
  };

  const handleSubmitFinalApplication = async () => {
    if (!canSubmitApplication) {
      setSubmissionError('Please verify your runner account email address before submitting your application.');
      return;
    }
    setIsSubmitting(true);
    setSubmissionError('');
    try {
      const result = await VerificationService.submitRunnerApplication({
        fullName,
        phone,
        email: email || undefined,
        city,
        homeArea,
        preferredLanguage,
        selectedTaskTypes,
        transportMethod,
        availability,
        experienceMotivation,
        confirmedAccurate,
        understandsNoGuarantee,
        identityVerificationConsent,
      });

      TumaDraftStorage.clearRunnerApplicationDraft();
      setSubmittedApp({
        id: result.applicationId,
        fullName,
        phone,
        email: email || undefined,
        city,
        homeArea,
        preferredLanguage,
        selectedTaskTypes,
        transportMethod,
        availability,
        experienceMotivation,
        confirmedAccurate,
        understandsNoGuarantee,
        status: result.status,
      });
      setCurrentStep(5);
    } catch (error) {
      setSubmissionError(error instanceof Error ? error.message : 'Your application could not be saved. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartIdentityVerification = async () => {
    if (!canSubmitApplication) {
      setVerificationError('Please verify your email address before starting identity verification.');
      return;
    }
    setIsStartingVerification(true);
    setVerificationError('');
    try {
      const session = await VerificationService.createDiditSession();
      setDiditSession(session);
    } catch (error) {
      setVerificationError(error instanceof Error
        ? error.message
        : 'Identity verification could not start. Please try again.');
    } finally {
      setIsStartingVerification(false);
    }
  };

  const handleRequestRunnerAuth = () => {
    awaitingRunnerAuthRef.current = true;
    onRequestRunnerSignIn();
  };

  const handleSwitchAccountToRunner = async () => {
    awaitingRunnerAuthRef.current = true;
    await signOut();
    onRequestRunnerSignIn();
  };

  const handleResetAndClose = () => {
    awaitingRunnerAuthRef.current = false;
    setCurrentStep(0);
    setValidationError('');
    setSubmissionError('');
    setVerificationError('');
    setSubmittedApp(null);
    setDiditSession(null);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/90 shrink-0">
          <div>
            <div className="inline-flex items-center space-x-1.5 text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
              <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>TUMA Runner Network</span>
            </div>
            <h3 className="text-base sm:text-xl font-bold text-slate-900 font-heading">
              {currentStep === 0 && "Become a TUMA Runner"}
              {currentStep === 1 && "Tell us about yourself"}
              {currentStep === 2 && "How would you like to help?"}
              {currentStep === 3 && "Help us keep TUMA safe"}
              {currentStep === 4 && "Review your application"}
              {currentStep === 5 && "Application Received"}
            </h3>
          </div>
          <button
            onClick={handleResetAndClose}
            aria-label="Close runner application modal"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Indicator Bar (Steps 1 to 4) */}
        {currentStep >= 1 && currentStep <= 4 && (
          <div className="px-4 sm:px-6 py-2.5 bg-emerald-50/70 border-b border-emerald-100/80 flex items-center justify-between text-xs font-medium text-slate-600 shrink-0">
            <div className="flex items-center space-x-2">
              <span className="font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md text-[11px]">
                Step {currentStep} of 4
              </span>
              <span className="text-slate-700 font-semibold hidden sm:inline">
                {currentStep === 1 && "Personal details"}
                {currentStep === 2 && "Runner profile"}
                {currentStep === 3 && "Safety & verification"}
                {currentStep === 4 && "Review & submit"}
              </span>
            </div>

            {/* Progress dots */}
            <div className="flex items-center space-x-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((s) => (
                <div
                  key={s}
                  className={`h-2 rounded-full transition-all ${
                    s === currentStep
                      ? 'w-6 bg-emerald-600'
                      : s < currentStep
                      ? 'w-2 bg-emerald-400'
                      : 'w-2 bg-slate-200'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          
          {/* STEP 0: INTRODUCTION SCREEN */}
          {currentStep === 0 && (
            <div className="space-y-6">
              <div className="text-center sm:text-left space-y-2">
                <h4 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-heading">
                  Earn by helping your community.
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Join TUMA as a runner and earn money by completing errands, deliveries and everyday tasks in your area.
                </p>
              </div>

              {/* How it Works Section */}
              <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-5 space-y-4">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center space-x-1.5">
                  <Award className="w-4 h-4 text-emerald-600" />
                  <span>How it works</span>
                </div>

                <div className="space-y-3">
                  {[
                    { step: '1', title: 'Apply to become a runner', desc: 'Fill in your basic information, location, and errand preferences.' },
                    { step: '2', title: 'Complete your profile', desc: 'Specify your transport method, availability, and contact details.' },
                    { step: '3', title: 'Verify your identity', desc: 'Complete a secure identity check with Didit. TUMA Operations reviews your application separately.' },
                    { step: '4', title: 'Receive nearby task opportunities', desc: 'Get matched with customers needing errands in your neighborhood.' },
                    { step: '5', title: 'Earn after completing tasks', desc: 'Get compensated fairly for every successfully delivered errand.' },
                  ].map((item) => (
                    <div key={item.step} className="flex items-start space-x-3 text-xs">
                      <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {item.step}
                      </div>
                      <div>
                        <span className="font-bold text-slate-900">{item.title}</span>
                        <p className="text-slate-500 text-[11px] mt-0.5">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* CTA & Reassurance */}
              <div className="space-y-3 pt-2">
                {canSubmitApplication ? (
                  isCheckingExistingStatus ? (
                    <div className="flex items-center justify-center space-x-2 py-4 text-xs text-slate-600 bg-slate-50 rounded-xl border border-slate-200">
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                      <span>Checking your runner application status…</span>
                    </div>
                  ) : existingVerificationStatus?.applicationStatus ? (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 font-medium">
                        You already have a runner application on file for <strong>{profile?.email || user?.email}</strong>. Review your application and identity verification progress below.
                      </div>
                      <RunnerVerificationStatusCard
                        profile={profile}
                        isPrototypeSession={isPrototypeSession}
                      />
                      {existingVerificationStatus.identityStatus !== 'approved' && (
                        diditSession ? (
                          <a
                            href={diditSession.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-all shadow-md flex items-center justify-center space-x-2"
                          >
                            <span>Continue Didit Identity Verification</span>
                            <ArrowRight className="w-4 h-4" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={handleStartIdentityVerification}
                            disabled={isStartingVerification}
                            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl text-sm font-bold transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer"
                          >
                            <span>{isStartingVerification ? 'Preparing Didit session…' : 'Continue / Start Identity Verification'}</span>
                            {!isStartingVerification && <ArrowRight className="w-4 h-4" />}
                          </button>
                        )
                      )}
                      {verificationError && (
                        <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl" role="alert">
                          {verificationError}
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setValidationError('');
                        setCurrentStep(1);
                      }}
                      id="start-runner-application-btn"
                      className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-sm font-bold transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer"
                    >
                      <span>Continue your application</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )
                ) : requiresEmailVerification ? (
                  <EmailVerificationRequiredCard
                    title="Verify your runner email to continue"
                    description="Runners must verify their email address before submitting an application or starting Didit identity verification."
                    onVerified={() => {
                      const draft = TumaDraftStorage.getRunnerApplicationDraft();
                      if (draft && draft.step >= 1 && draft.step <= 4) {
                        setCurrentStep(draft.step);
                      }
                    }}
                  />
                ) : hasRoleMismatch ? (
                  <div className="space-y-3">
                    <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1">
                      <div className="font-bold">Signed in as a {profile?.role?.replace(/_/g, ' ')} account</div>
                      <p className="text-amber-800 leading-relaxed">
                        You are currently signed in as <strong>{profile?.email || user?.email}</strong>. Runner applications must be submitted from a dedicated Runner account.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSwitchAccountToRunner}
                      className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-bold transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out &amp; Continue with a Runner Account</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-center text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                      Sign in or create a Runner account to save an application linked to your account.
                    </p>
                    <button
                      type="button"
                      onClick={handleRequestRunnerAuth}
                      className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer"
                    >
                      <span>Sign in or create Runner account</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <p className="text-center text-xs text-slate-500 flex items-center justify-center space-x-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Applying is free. TUMA will review runner applications before activation.</span>
                </p>
              </div>
            </div>
          )}

          {/* STEP 1: PERSONAL DETAILS */}
          {currentStep === 1 && (
            <form onSubmit={handleValidateStep1} className="space-y-5">
              {validationError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-medium flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Full Name (as on National ID) *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full legal name"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 focus:bg-white transition-colors"
                />
              </div>

              {/* Mobile Phone & Optional Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Mobile Number (+265) *
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      inputMode="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+265 999 123 456"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 focus:bg-white font-mono"
                    />
                    <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Email Address <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 focus:bg-white"
                    />
                    <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                  </div>
                </div>
              </div>

              {/* City Hub & Residential Area */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Malawi City Hub *
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value as MalawiCity)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:border-emerald-600 focus:bg-white cursor-pointer"
                  >
                    {MALAWI_CITIES.map((c) => (
                      <option key={c.city} value={c.city}>
                        {c.city}
                      </option>
                    ))}
                    <option value="Other">Other Region in Malawi</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Area / Neighbourhood *
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={homeArea}
                      onChange={(e) => setHomeArea(e.target.value)}
                      placeholder="e.g. Area 25, Namiwawa, Mzuzu CBD"
                      className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 focus:bg-white"
                    />
                    <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                  </div>
                </div>
              </div>

              {/* Preferred Language */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Preferred Language *
                </label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as RunnerLanguageOption)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:border-emerald-600 focus:bg-white cursor-pointer"
                >
                  <option value="Both">Both (English & Chichewa)</option>
                  <option value="Chichewa">Chichewa</option>
                  <option value="English">English</option>
                </select>
              </div>

              {/* Step 1 Actions */}
              <div className="pt-3 flex justify-between items-center border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setValidationError('');
                    setCurrentStep(0);
                  }}
                  className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center space-x-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Overview</span>
                </button>

                <button
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer shadow-sm"
                >
                  <span>Continue to Runner Profile</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: RUNNER PROFILE */}
          {currentStep === 2 && (
            <form onSubmit={handleValidateStep2} className="space-y-5">
              {validationError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-medium flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                  Select Task Types You Would Like to Handle *
                </label>
                <p className="text-[11px] text-slate-500 mb-3">
                  Choose one or more errand categories you feel confident executing.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TASK_CATEGORIES_OPTIONS.map((cat) => {
                    const isSelected = selectedTaskTypes.includes(cat.id);
                    const IconComponent = cat.icon;
                    return (
                      <button
                        type="button"
                        key={cat.id}
                        onClick={() => toggleTaskType(cat.id)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start space-x-3 ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50/80 ring-2 ring-emerald-600/20 text-slate-900 shadow-xs'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className={`p-2 rounded-xl shrink-0 ${isSelected ? 'bg-emerald-200 text-emerald-900' : 'bg-slate-100 text-slate-500'}`}>
                          <IconComponent className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-900 truncate">{cat.title}</span>
                            <div className={`w-4 h-4 rounded-md border flex items-center justify-center ml-2 ${
                              isSelected ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                            }`}>
                              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{cat.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Transport Method */}
              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1.5">
                  Primary Transport Method *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {TRANSPORT_OPTIONS.map((opt) => {
                    const isSelected = transportMethod === opt.id;
                    const Icon = opt.icon;
                    return (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={() => setTransportMethod(opt.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center space-x-2.5 ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50/90 text-emerald-950 font-bold'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-emerald-700' : 'text-slate-400'}`} />
                        <span className="text-xs">{opt.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Typical Availability */}
              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1.5">
                  Typical Availability *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {AVAILABILITY_OPTIONS.map((avail) => {
                    const isSelected = availability === avail;
                    return (
                      <button
                        type="button"
                        key={avail}
                        onClick={() => setAvailability(avail)}
                        className={`py-2 px-3 rounded-xl border text-center text-xs font-semibold transition-all cursor-pointer ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-900 font-bold'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        {avail}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Experience / Motivation */}
              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1.5">
                  Experience & Motivation <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={experienceMotivation}
                  onChange={(e) => setExperienceMotivation(e.target.value)}
                  placeholder="Share any prior courier, customer service, or local navigation experience, and why you would like to be a runner..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 focus:bg-white"
                />
              </div>

              {/* Step 2 Actions */}
              <div className="pt-3 flex justify-between items-center border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setValidationError('');
                    setCurrentStep(1);
                  }}
                  className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center space-x-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <button
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer shadow-sm"
                >
                  <span>Continue to Safety & Verification</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: SAFETY AND VERIFICATION */}
          {currentStep === 3 && (
            <form onSubmit={handleValidateStep3} className="space-y-5">
              {validationError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl font-medium flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}

              {/* Explanatory Banner */}
              <div className="bg-emerald-50/80 border border-emerald-200/90 rounded-2xl p-4 flex items-start space-x-3">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 space-y-1">
                  <span className="font-bold text-emerald-950 block">Identity verification with Didit</span>
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    Didit will process the identity documents and checks required by its verification workflow. TUMA stores your application and verification status, not document images or biometric files. Didit approval does not grant TUMA operational approval or permission to accept tasks.
                  </p>
                </div>
              </div>

              {/* Safety Checkboxes */}
              <div className="space-y-2.5 pt-1">
                <label className="flex items-start space-x-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmedAccurate}
                    onChange={(e) => setConfirmedAccurate(e.target.checked)}
                    className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span className="text-xs text-slate-700">
                    <strong className="text-slate-900">I confirm that the information I have provided is accurate.</strong>
                  </span>
                </label>

                <label className="flex items-start space-x-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={understandsNoGuarantee}
                    onChange={(e) => setUnderstandsNoGuarantee(e.target.checked)}
                    className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span className="text-xs text-slate-700">
                    <strong className="text-slate-900">I understand that submitting an application does not guarantee approval.</strong>
                  </span>
                </label>

                <label className="flex items-start space-x-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={identityVerificationConsent}
                    onChange={(e) => setIdentityVerificationConsent(e.target.checked)}
                    className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span className="text-xs text-slate-700">
                    <strong className="text-slate-900">I consent to identity verification through Didit and understand that it may process identity documents and biometric information required by the workflow.</strong>
                  </span>
                </label>
              </div>

              {/* Step 3 Actions */}
              <div className="pt-3 flex justify-between items-center border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setValidationError('');
                    setCurrentStep(2);
                  }}
                  className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center space-x-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <button
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer shadow-sm"
                >
                  <span>Continue to Review</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: REVIEW & SUBMIT */}
          {currentStep === 4 && (
            <div className="space-y-5">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                    Application Summary
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    Ready to Submit
                  </span>
                </div>

                {/* Section 1: Personal Details */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase">Personal Details</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="text-[11px] text-emerald-700 font-bold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-white p-3 rounded-xl border border-slate-100">
                    <div>
                      <span className="text-slate-400 block text-[11px]">Full Name:</span>
                      <span className="font-bold text-slate-900">{fullName}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Phone:</span>
                      <span className="font-mono text-slate-800">{phone}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Email:</span>
                      <span className="text-slate-800">{email || 'Not provided'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Preferred Language:</span>
                      <span className="text-slate-800">{preferredLanguage}</span>
                    </div>
                  </div>
                </div>

                {/* Section 2: City & Area */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase">City & Location</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="text-[11px] text-emerald-700 font-bold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <div className="text-xs bg-white p-3 rounded-xl border border-slate-100 flex justify-between">
                    <div>
                      <span className="text-slate-400 block text-[11px]">Malawi Hub:</span>
                      <span className="font-bold text-slate-900">{city}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Neighbourhood:</span>
                      <span className="font-semibold text-slate-800">{homeArea}</span>
                    </div>
                  </div>
                </div>

                {/* Section 3: Task Preferences */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase">Task Preferences</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="text-[11px] text-emerald-700 font-bold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-100 flex flex-wrap gap-1.5">
                    {selectedTaskTypes.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 bg-emerald-50 text-emerald-800 font-semibold rounded-lg text-xs border border-emerald-100"
                      >
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>{t}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Section 4: Transport & Availability */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase">Transport & Availability</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="text-[11px] text-emerald-700 font-bold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs bg-white p-3 rounded-xl border border-slate-100">
                    <div>
                      <span className="text-slate-400 block text-[11px]">Transport:</span>
                      <span className="font-bold text-slate-900">{transportMethod}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Availability:</span>
                      <span className="font-semibold text-slate-800">{availability}</span>
                    </div>
                  </div>
                </div>

                {/* Section 5: Identity Verification */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 uppercase">Safety & Verification</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(3)}
                      className="text-[11px] text-emerald-700 font-bold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <div className="text-xs bg-white p-3 rounded-xl border border-slate-100">
                    <span className="font-semibold text-slate-800">
                      Identity verification is handled by Didit. TUMA does not ask for your ID number in this application.
                    </span>
                  </div>
                </div>
              </div>

              {/* Note */}
              <div className="p-3.5 bg-slate-100 rounded-xl text-xs text-slate-600 flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <span>
                  Your application and identity-verification result are separate from TUMA Operations approval. You cannot accept tasks until TUMA independently approves your runner account.
                </span>
              </div>

              {submissionError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl" role="alert">
                  {submissionError}
                </div>
              )}

              {/* Step 4 Actions */}
              <div className="pt-2 flex justify-between items-center border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCurrentStep(3)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center space-x-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={handleSubmitFinalApplication}
                  id="final-submit-runner-application"
                  disabled={isSubmitting}
                  className="px-8 py-3.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center space-x-2 cursor-pointer"
                >
                  <span>{isSubmitting ? 'Saving application...' : 'Submit application'}</span>
                  {!isSubmitting && <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {/* STEP 5: SUCCESS STATE */}
          {currentStep === 5 && submittedApp && (
            <div className="text-center py-6 space-y-5">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <div className="space-y-2">
                <h4 className="text-xl font-bold text-slate-900 font-heading">
                  Your runner application has been received
                </h4>
                <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                  Your application is saved. Complete identity verification below; TUMA Operations will make a separate approval decision.
                </p>
              </div>

              {/* Application Reference Box */}
              <div className="bg-slate-900 text-white rounded-2xl p-5 max-w-sm mx-auto space-y-2 text-center border border-slate-800 shadow-md">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Application Reference
                </div>
                <div className="text-2xl font-extrabold font-mono tracking-widest text-emerald-300">
                  {submittedApp.id}
                </div>
                <p className="text-xs text-slate-300 pt-1 border-t border-slate-800">
                  Please save this reference code for your records.
                </p>
              </div>

              {/* Applicant Snapshot */}
              <div className="bg-slate-50 rounded-2xl p-4 text-left max-w-md mx-auto border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Applicant:</span>
                  <span className="font-bold text-slate-900">{submittedApp.fullName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">City Hub:</span>
                  <span className="font-semibold text-slate-800">{submittedApp.city} ({submittedApp.homeArea})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Transport:</span>
                  <span className="font-semibold text-slate-800">{submittedApp.transportMethod}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status:</span>
                  <span className="font-bold text-emerald-700">Pending Operations Review</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Identity check:</span>
                  <span className="font-semibold text-slate-800">
                    {diditSession?.providerStatus || 'Not started'}
                  </span>
                </div>
              </div>

              {verificationError && (
                <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl max-w-md mx-auto" role="alert">
                  {verificationError}
                </div>
              )}

              {diditSession ? (
                <a
                  href={diditSession.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center space-x-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm"
                >
                  <span>Open secure identity verification</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={handleStartIdentityVerification}
                  disabled={isStartingVerification}
                  className="inline-flex items-center justify-center space-x-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-sm"
                >
                  <span>{isStartingVerification ? 'Preparing verification...' : 'Start identity verification'}</span>
                  {!isStartingVerification && <ArrowRight className="w-4 h-4" />}
                </button>
              )}

              <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                Completing Didit verification does not activate your Runner account or grant task access.
              </p>

              {/* Back to Home CTA */}
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm"
                >
                  Back to Home
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
