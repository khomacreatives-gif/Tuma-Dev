import React, { useEffect, useState } from 'react';
import { X, ShieldCheck, CheckCircle2, LogIn, UserPlus, Clock, AlertCircle } from 'lucide-react';
import { OnlineServiceService } from '../../services/onlineService.service';
import { MalawiCity, OnlineServiceProviderProfile } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { TumaDraftStorage } from '../../data/tumaDraftStorage';
import { isActiveOpsAdminProfile } from '../../lib/opsAuthorization';
import { EmailVerificationRequiredCard } from '../auth/EmailVerificationRequiredCard';

interface OnlineProviderApplyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onRequestSignIn?: (mode?: 'login' | 'register') => void;
}

export const OnlineProviderApplyModal: React.FC<OnlineProviderApplyModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onRequestSignIn,
}) => {
  const { profile, user, isAuthenticated, isPrototypeSession, emailVerified } = useAuth();
  const hasRealSession = Boolean(isAuthenticated && !isPrototypeSession && user?.uid);
  const requiresEmailVerification = Boolean(
    hasRealSession && !emailVerified && !isActiveOpsAdminProfile(profile)
  );

  const [fullName, setFullName] = useState('');
  const [professionalDisplayName, setProfessionalDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [city, setCity] = useState<MalawiCity>('Lilongwe');
  const [country, setCountry] = useState('Malawi');
  const [expertiseAreas, setExpertiseAreas] = useState('');
  const [servicesOffered, setServicesOffered] = useState('');
  const [experienceSummary, setExperienceSummary] = useState('');
  const [portfolioTitle, setPortfolioTitle] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<'English' | 'Chichewa' | 'Both'>('English');
  const [availability, setAvailability] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const [existingApplication, setExistingApplication] = useState<OnlineServiceProviderProfile | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const draft = TumaDraftStorage.getOnlineProviderDraft();
    if (draft) {
      setFullName(draft.fullName || '');
      setProfessionalDisplayName(draft.professionalDisplayName || '');
      setBio(draft.bio || '');
      setCity(draft.city || 'Lilongwe');
      setCountry(draft.country || 'Malawi');
      setExpertiseAreas(draft.expertiseAreas || '');
      setServicesOffered(draft.servicesOffered || '');
      setExperienceSummary(draft.experienceSummary || '');
      setPortfolioTitle(draft.portfolioTitle || '');
      setPortfolioUrl(draft.portfolioUrl || '');
      setPreferredLanguage(draft.preferredLanguage || 'English');
      setAvailability(draft.availability || '');
      setContactEmail(draft.contactEmail || profile?.email || user?.email || '');
      setContactPhone(draft.contactPhone || profile?.phoneNumber || '');
    } else {
      setFullName(profile?.fullName || '');
      setProfessionalDisplayName(profile?.publicDisplayName || '');
      setBio(profile?.publicBio || '');
      setCity((profile?.cityHub as MalawiCity) || 'Lilongwe');
      setCountry('Malawi');
      setContactEmail(profile?.email || user?.email || '');
      setContactPhone(profile?.phoneNumber || '');
    }

    setSuccess(false);
    setError(null);
  }, [isOpen, profile, user]);

  useEffect(() => {
    if (!isOpen || !hasRealSession || requiresEmailVerification || !user?.uid) {
      setExistingApplication(null);
      return;
    }

    let active = true;
    setLoadingExisting(true);
    OnlineServiceService.getMyProviderApplication(user.uid)
      .then((app) => {
        if (!active) return;
        setExistingApplication(app);
        if (app && !TumaDraftStorage.getOnlineProviderDraft()) {
          setFullName(app.fullName || '');
          setProfessionalDisplayName(app.professionalDisplayName || '');
          setBio(app.bio || '');
          setCity((app.city as MalawiCity) || 'Lilongwe');
          setCountry(app.country || 'Malawi');
          setExpertiseAreas((app.expertiseAreas || []).join(', '));
          setServicesOffered((app.servicesOffered || []).join(', '));
          setExperienceSummary(app.experienceSummary || '');
          setPortfolioTitle(app.portfolioSamples?.[0]?.title || '');
          setPortfolioUrl(app.portfolioSamples?.[0]?.url || '');
          setPreferredLanguage(app.preferredLanguage || 'English');
          setAvailability(app.availability || '');
          setContactEmail(app.contactEmail || '');
          setContactPhone(app.contactPhone || '');
        }
      })
      .catch((err) => {
        if (!active) return;
        console.warn('Unable to load existing online provider application:', err);
      })
      .finally(() => {
        if (active) setLoadingExisting(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, hasRealSession, user?.uid]);

  if (!isOpen) return null;

  const persistCurrentDraft = () => {
    TumaDraftStorage.saveOnlineProviderDraft({
      fullName,
      professionalDisplayName,
      bio,
      city,
      country,
      expertiseAreas,
      servicesOffered,
      experienceSummary,
      portfolioTitle,
      portfolioUrl,
      preferredLanguage,
      availability,
      contactEmail,
      contactPhone,
    });
  };

  const handleRequestSignIn = (mode: 'login' | 'register') => {
    persistCurrentDraft();
    onRequestSignIn?.(mode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasRealSession || !user?.uid) {
      handleRequestSignIn('login');
      return;
    }
    if (requiresEmailVerification) {
      persistCurrentDraft();
      setError('Verify your email address before submitting an online provider application.');
      return;
    }

    if (!fullName.trim() || !professionalDisplayName.trim() || !bio.trim() || !contactPhone.trim()) {
      setError('Please fill in all required professional profile fields.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const portfolioSamples =
        portfolioTitle.trim() && portfolioUrl.trim()
          ? [{ title: portfolioTitle.trim(), url: portfolioUrl.trim(), description: 'Applicant portfolio sample' }]
          : [];

      await OnlineServiceService.submitProviderApplication({
        uid: user.uid,
        fullName: fullName.trim(),
        professionalDisplayName: professionalDisplayName.trim(),
        ...(profile?.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
        bio: bio.trim(),
        city,
        country: country.trim() || 'Malawi',
        expertiseAreas: expertiseAreas.split(',').map((s) => s.trim()).filter(Boolean),
        servicesOffered: servicesOffered.split(',').map((s) => s.trim()).filter(Boolean),
        experienceSummary: experienceSummary.trim(),
        portfolioSamples,
        preferredLanguage,
        availability: availability.trim(),
        contactEmail: contactEmail.trim(),
        contactPhone: contactPhone.trim(),
      });

      TumaDraftStorage.clearOnlineProviderDraft();
      setSuccess(true);
      onSuccess();
      setTimeout(() => {
        onClose();
      }, 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit online provider application.');
    } finally {
      setSubmitting(false);
    }
  };

  const isApplicationLocked = Boolean(
    existingApplication &&
      (existingApplication.status === 'under_review' ||
        existingApplication.status === 'approved' ||
        existingApplication.status === 'suspended')
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200 my-8">
        <div className="bg-emerald-900 text-white p-6 md:p-8 flex items-center justify-between relative">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 text-xs font-semibold px-3 py-1 rounded-full uppercase tracking-wide">
              <ShieldCheck className="w-4 h-4" /> Professional Provider Program
            </div>
            <h2 className="text-2xl font-bold font-heading">Apply as TUMA Online Service Provider</h2>
            <p className="text-slate-300 text-sm">Offer your professional and digital services to clients across Malawi.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close application modal"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!hasRealSession ? (
          <div className="p-8 space-y-5 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto border border-emerald-200">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <div className="space-y-2 max-w-md mx-auto">
              <h3 className="text-xl font-bold text-slate-900 font-heading">Sign in to Apply</h3>
              <p className="text-sm text-slate-600">
                Online service provider applications are linked to your verified TUMA account so operations can review your submission and track your approval status.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                type="button"
                onClick={() => handleRequestSignIn('login')}
                className="px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4" /> Sign In to Continue
              </button>
              <button
                type="button"
                onClick={() => handleRequestSignIn('register')}
                className="px-6 py-3 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-emerald-700" /> Create Account
              </button>
            </div>
          </div>
        ) : requiresEmailVerification ? (
          <div className="p-6">
            <EmailVerificationRequiredCard
              title="Verify your email to apply as an Online Provider"
              description="Online service provider applications require a verified email address linked to your TUMA account."
              onSignOut={onClose}
            />
          </div>
        ) : loadingExisting ? (
          <div className="p-10 text-center text-sm text-slate-500">Checking your application status...</div>
        ) : success ? (
          <div className="p-12 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h3 className="text-2xl font-bold text-slate-900 font-heading">Application Submitted Successfully!</h3>
            <p className="text-slate-600 max-w-md mx-auto">
              Your online provider application has been submitted to the TUMA operations team for review. Your public profile will only be published after approval.
            </p>
          </div>
        ) : isApplicationLocked && existingApplication ? (
          <div className="p-8 space-y-5">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-2">
              <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                <Clock className="w-4 h-4 text-emerald-700" />
                <span>
                  Application Status:{' '}
                  <span className="uppercase">{existingApplication.status.replace('_', ' ')}</span>
                </span>
              </div>
              <p className="text-xs text-emerald-800">
                {existingApplication.status === 'approved'
                  ? 'Your online service provider profile is approved.'
                  : existingApplication.status === 'under_review'
                    ? 'The TUMA operations team is currently reviewing your credentials and portfolio.'
                    : 'This online provider profile is currently suspended.'}
              </p>
              {existingApplication.adminNotes && (
                <p className="text-xs text-slate-700 bg-white rounded-xl p-3 border border-emerald-200">
                  <strong>Operations Note:</strong> {existingApplication.adminNotes}
                </p>
              )}
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <div><strong>Professional Name:</strong> {existingApplication.professionalDisplayName}</div>
              <div><strong>City Hub:</strong> {existingApplication.city}</div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 md:p-8 space-y-5 max-h-[75vh] overflow-y-auto">
            {existingApplication && (
              <div
                className={`rounded-2xl border px-4 py-3 text-xs space-y-1 ${
                  existingApplication.status === 'rejected'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Current Application Status: {existingApplication.status.replace('_', ' ').toUpperCase()}
                  </span>
                </div>
                {existingApplication.adminNotes && (
                  <p>Operations feedback: {existingApplication.adminNotes}</p>
                )}
                <p>You can update your details below and resubmit for review.</p>
              </div>
            )}

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Full Legal Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="Enter your legal full name"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Professional / Business Name *</label>
                <input
                  type="text"
                  required
                  value={professionalDisplayName}
                  onChange={(e) => setProfessionalDisplayName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="e.g. Your practice or studio name"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Professional Bio & Expertise Summary *</label>
              <textarea
                required
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                placeholder="Describe your background, qualifications, and how you help clients..."
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">City Hub *</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value as MalawiCity)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                >
                  <option value="Lilongwe">Lilongwe</option>
                  <option value="Blantyre">Blantyre</option>
                  <option value="Zomba">Zomba</option>
                  <option value="Mzuzu">Mzuzu</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Preferred Language *</label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as 'English' | 'Chichewa' | 'Both')}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                >
                  <option value="English">English</option>
                  <option value="Chichewa">Chichewa</option>
                  <option value="Both">Both (English & Chichewa)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Areas of Expertise (comma separated) *</label>
                <input
                  type="text"
                  required
                  value={expertiseAreas}
                  onChange={(e) => setExpertiseAreas(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="e.g. Financial Modeling, Business Plans"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Services Offered (comma separated) *</label>
                <input
                  type="text"
                  required
                  value={servicesOffered}
                  onChange={(e) => setServicesOffered(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="e.g. CV writing, Pitch decks"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Experience Summary *</label>
                <input
                  type="text"
                  required
                  value={experienceSummary}
                  onChange={(e) => setExperienceSummary(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="Years of experience & key achievements"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Weekly Availability *</label>
                <input
                  type="text"
                  required
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="e.g. Weekdays 8am–5pm (15 hrs/week)"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Portfolio Sample Title</label>
                <input
                  type="text"
                  value={portfolioTitle}
                  onChange={(e) => setPortfolioTitle(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="Optional title of past work"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Portfolio Link / URL</label>
                <input
                  type="url"
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="https://... (optional)"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Contact Email *</label>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="name@example.com"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Contact Phone (+265) *</label>
                <input
                  type="text"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="+265 999 000 000"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-3 rounded-xl border border-slate-200 text-slate-700 font-semibold text-sm hover:bg-slate-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-8 py-3 rounded-xl shadow-lg transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? 'Submitting Application...'
                  : existingApplication
                    ? 'Update & Resubmit Application'
                    : 'Submit Provider Application'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
