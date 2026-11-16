import React, { useState } from 'react';
import { X, Briefcase, ShieldCheck, CheckCircle2, Award, Upload } from 'lucide-react';
import { OnlineServiceService, ONLINE_SERVICE_CATEGORIES } from '../../services/onlineService.service';
import { MalawiCity } from '../../types';
import { useAuth } from '../../context/AuthContext';

interface OnlineProviderApplyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const OnlineProviderApplyModal: React.FC<OnlineProviderApplyModalProps> = ({
  isOpen,
  onClose,
  onSuccess
}) => {
  const { profile, user } = useAuth();
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [professionalDisplayName, setProfessionalDisplayName] = useState(profile?.publicDisplayName || '');
  const [bio, setBio] = useState(profile?.publicBio || '');
  const [city, setCity] = useState<MalawiCity>((profile?.cityHub as MalawiCity) || 'Lilongwe');
  const [country, setCountry] = useState('Malawi');
  const [expertiseAreas, setExpertiseAreas] = useState<string>('Business Plans, Financial Projections, Corporate Strategy');
  const [servicesOffered, setServicesOffered] = useState<string>('Business plan drafting, pitch deck design, feasibility studies');
  const [experienceSummary, setExperienceSummary] = useState('5+ years advising Malawian SMEs and corporate enterprises.');
  const [portfolioTitle, setPortfolioTitle] = useState('Sample SME Business Plan');
  const [portfolioUrl, setPortfolioUrl] = useState('https://example.com/sample-work.pdf');
  const [preferredLanguage, setPreferredLanguage] = useState<'English' | 'Chichewa' | 'Both'>('English');
  const [availability, setAvailability] = useState('Full-time weekdays (20 hours/week)');
  const [contactEmail, setContactEmail] = useState(profile?.email || user?.email || '');
  const [contactPhone, setContactPhone] = useState(profile?.phoneNumber || '+265 99');
  
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !professionalDisplayName || !bio || !contactPhone) {
      setError('Please fill in all required professional profile fields.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await OnlineServiceService.submitProviderApplication({
        uid: profile?.uid || user?.uid || 'demo-user-uid',
        fullName,
        professionalDisplayName,
        avatarUrl: profile?.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
        bio,
        city,
        country,
        expertiseAreas: expertiseAreas.split(',').map(s => s.trim()).filter(Boolean),
        servicesOffered: servicesOffered.split(',').map(s => s.trim()).filter(Boolean),
        experienceSummary,
        portfolioSamples: [{ title: portfolioTitle, url: portfolioUrl, description: 'Verified professional sample' }],
        preferredLanguage,
        availability,
        contactEmail,
        contactPhone,
        adminNotes: ''
      });

      setSuccess(true);
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit online provider application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200 my-8">
        {/* Header */}
        <div className="bg-emerald-900 text-white p-6 md:p-8 flex items-center justify-between relative">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 text-xs font-semibold px-3 py-1 rounded-full uppercase tracking-wide">
              <ShieldCheck className="w-4 h-4" /> Professional Provider Program
            </div>
            <h2 className="text-2xl font-bold font-heading">Apply as TUMA Online Service Provider</h2>
            <p className="text-slate-300 text-sm">Offer your professional and digital services to clients across Malawi.</p>
          </div>
          <button
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {success ? (
          <div className="p-12 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h3 className="text-2xl font-bold text-slate-900 font-heading">Application Submitted Successfully!</h3>
            <p className="text-slate-600 max-w-md mx-auto">
              Your online provider application has been submitted to the TUMA operations team for review. You will be notified once approved.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 md:p-8 space-y-6 max-h-[75vh] overflow-y-auto">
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
                  placeholder="e.g. Chikondi Phiri"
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
                  placeholder="e.g. Apex Business Advisory"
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
                  onChange={(e) => setPreferredLanguage(e.target.value as any)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                >
                  <option value="English">English</option>
                  <option value="Chichewa">Chichewa</option>
                  <option value="Both">Both (English & Chichewa)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Areas of Expertise (comma separated) *</label>
              <input
                type="text"
                required
                value={expertiseAreas}
                onChange={(e) => setExpertiseAreas(e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                placeholder="e.g. Financial Modeling, Business Plans, Corporate Law"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Portfolio Sample Title *</label>
                <input
                  type="text"
                  required
                  value={portfolioTitle}
                  onChange={(e) => setPortfolioTitle(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="e.g. Sample Company Profile"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Portfolio Sample Link / URL *</label>
                <input
                  type="url"
                  required
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  placeholder="https://..."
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
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-3 rounded-xl border border-slate-200 text-slate-700 font-semibold text-sm hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-8 py-3 rounded-xl shadow-lg transition flex items-center gap-2 disabled:opacity-50"
              >
                {submitting ? 'Submitting Application...' : 'Submit Provider Application'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
