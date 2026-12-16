import React, { useState } from 'react';
import {
  X,
  Building2,
  Award,
  Sparkles,
  CheckCircle2,
  Mail,
  MapPin,
  ArrowRight,
  Send,
  Target,
  Eye,
  HeartHandshake
} from 'lucide-react';
import { BRAND } from '../../data/tumaData';
import { EmailService } from '../../services/email.service';
import { isDemoModeAllowed } from '../../lib/workspaceAccess';

interface KhomaCreativesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function KhomaCreativesModal({
  isOpen,
  onClose,
}: KhomaCreativesModalProps) {
  const [activeTab, setActiveTab] = useState<'about' | 'services' | 'track_record' | 'contact'>('about');

  // Contact Form state
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [serviceType, setServiceType] = useState('Branding & Visual Identity');
  const [projectBrief, setProjectBrief] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Prototype-only: the inquiry form's EmailService does not send mail yet.
  // Hidden in production until a real delivery path exists.
  if (!isOpen || !isDemoModeAllowed()) return null;

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !clientEmail.trim() || !projectBrief.trim()) return;

    setIsSubmitting(true);
    try {
      await EmailService.sendTransactionalEmail({
        recipientName: 'KHOMA Creatives Team',
        recipientEmail: 'info@tumamw.com',
        subject: `New Client Agency Inquiry: ${serviceType}`,
        title: `Agency Inquiry from ${clientName}`,
        message: `Client Name: ${clientName}\nClient Email: ${clientEmail}\nService Requested: ${serviceType}\n\nProject Brief:\n${projectBrief}`,
      });

      setSubmitSuccess(true);
      setTimeout(() => {
        setSubmitSuccess(false);
        setClientName('');
        setClientEmail('');
        setProjectBrief('');
        setActiveTab('about');
      }, 3000);
    } catch (err) {
      console.error('[KhomaCreativesModal] Inquiry error:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="khoma-modal-title"
    >
      <div className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 text-slate-900 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-950 via-emerald-950 to-slate-900 text-white p-6 sm:p-8 flex items-center justify-between relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-6 right-6 p-2 rounded-full hover:bg-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-6 w-6" />
          </button>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-extrabold uppercase tracking-wider">
              <Sparkles className="h-3.5 id w-3.5" />
              <span>Parent Agency & Creative Studio</span>
            </div>
            <h2 id="khoma-modal-title" className="text-2xl sm:text-3xl font-black text-white font-heading tracking-tight">
              {BRAND.parentCompany}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl leading-relaxed">
              Established marketing & creative services agency based in Lilongwe, Malawi, founded and led by Kondwani Prince Phiri.
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="bg-white border-b border-slate-200 px-6 flex items-center gap-2 overflow-x-auto text-xs font-extrabold" aria-label="Khoma Sections">
          <button
            type="button"
            onClick={() => setActiveTab('about')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all ${
              activeTab === 'about' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            About & Founder
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('services')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all ${
              activeTab === 'services' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Core Services
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('track_record')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all ${
              activeTab === 'track_record' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Track Record & Achievements
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('contact')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all ${
              activeTab === 'contact' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Get in Touch
          </button>
        </nav>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
          {activeTab === 'about' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-2 space-y-4">
                  <h3 className="text-lg font-black text-slate-900 font-heading">
                    Empowering Businesses Across Malawi with Bold Creative Solutions
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    <strong>KHOMA Creatives</strong> is an established marketing and creative services agency based in Lilongwe, Malawi, founded and led by <strong>Kondwani Prince Phiri</strong>, a qualified marketing professional with over five years of hands-on industry experience. The agency specializes in branding, social media management, event organization, and integrated marketing, serving local businesses, SMEs, influencers, and celebrities across Malawi.
                  </p>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    Under Kondwani's leadership, KHOMA Creatives has successfully delivered 9 major events, manages 14 active social media accounts, and has assisted numerous businesses with branding — establishing the agency as a trusted name in Lilongwe's creative and marketing space.
                  </p>
                </div>

                <div className="p-5 rounded-3xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-800 font-black text-xs uppercase">
                    <Building2 className="h-4 w-4" />
                    <span>Agency Snapshot</span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div><span className="text-slate-400">Founder:</span> <strong className="text-slate-900">Kondwani Prince Phiri</strong></div>
                    <div><span className="text-slate-400">Headquarters:</span> <strong className="text-slate-900">Lilongwe, Malawi</strong></div>
                    <div><span className="text-slate-400">Experience:</span> <strong className="text-slate-900">5+ Years</strong></div>
                    <div><span className="text-slate-400">Contact Email:</span> <strong className="text-slate-900">info@tumamw.com</strong></div>
                  </div>
                </div>
              </div>

              {/* Mission & Vision */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div className="p-6 rounded-3xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center gap-2 font-black text-emerald-950 text-sm">
                    <Target className="h-4 w-4 text-emerald-700" />
                    <span>Our Mission</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    To empower businesses and individuals in Malawi with bold, creative marketing solutions that amplify their voices, elevate their brands, and drive measurable growth — making professional marketing accessible and impactful at every level of the market.
                  </p>
                </div>

                <div className="p-6 rounded-3xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center gap-2 font-black text-emerald-950 text-sm">
                    <Eye className="h-4 w-4 text-emerald-700" />
                    <span>Our Vision</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    To be Malawi's leading creative marketing agency — a recognized force for innovation, brand excellence, and economic empowerment, inspiring a new generation of creators and entrepreneurs across the region.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'services' && (
            <div className="space-y-5">
              <h3 className="text-base font-black text-slate-900 font-heading">
                Comprehensive Creative & Marketing Services
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="p-5 rounded-3xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <h4 className="font-extrabold text-slate-900 text-sm">Branding & Visual Identity</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Logo design, brand guidelines, visual identity systems, and brand strategy tailored to resonate with local and regional audiences.
                  </p>
                </div>

                <div className="p-5 rounded-3xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <h4 className="font-extrabold text-slate-900 text-sm">Social Media Management</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Managing 14+ active social media accounts for influencers, celebrities, and businesses. Content creation, scheduling, analytics, and growth strategy.
                  </p>
                </div>

                <div className="p-5 rounded-3xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <h4 className="font-extrabold text-slate-900 text-sm">Event Organization & Management</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Concept development, logistics, vendor coordination, marketing, and on-the-day management for corporate functions, product launches, and entertainment events.
                  </p>
                </div>

                <div className="p-5 rounded-3xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <h4 className="font-extrabold text-slate-900 text-sm">Marketing Strategy & Campaigns</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Integrated marketing campaigns combining digital and traditional channels rooted in a deep understanding of the Malawian market.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'track_record' && (
            <div className="space-y-6">
              <h3 className="text-base font-black text-slate-900 font-heading">
                Proven Track Record Across Malawi
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
                <div className="p-6 rounded-3xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="text-3xl font-black text-emerald-950 font-heading">9+</div>
                  <div className="text-xs font-bold text-emerald-900 uppercase">Successful Events</div>
                  <p className="text-[11px] text-slate-600">Corporate launches and entertainment activations across Malawi.</p>
                </div>

                <div className="p-6 rounded-3xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="text-3xl font-black text-emerald-950 font-heading">14</div>
                  <div className="text-xs font-bold text-emerald-900 uppercase">Social Accounts Managed</div>
                  <p className="text-[11px] text-slate-600">Growing audiences for influencers, celebrities, and SMEs.</p>
                </div>

                <div className="p-6 rounded-3xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="text-3xl font-black text-emerald-950 font-heading">5+ Yrs</div>
                  <div className="text-xs font-bold text-emerald-900 uppercase">Industry Experience</div>
                  <p className="text-[11px] text-slate-600">Trusted marketing and branding agency in Lilongwe.</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'contact' && (
            <div className="space-y-5 max-w-xl mx-auto">
              <div className="text-center space-y-1">
                <h3 className="text-base font-black text-slate-900 font-heading">
                  Partner with KHOMA Creatives
                </h3>
                <p className="text-xs text-slate-600">
                  Ready to elevate your brand or organize your next event? Reach out to our Lilongwe office.
                </p>
              </div>

              {submitSuccess ? (
                <div role="alert" className="p-6 rounded-3xl bg-emerald-50 border border-emerald-200 text-center space-y-2 text-emerald-900 font-bold">
                  <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto animate-bounce" />
                  <h4>Inquiry Sent Successfully!</h4>
                  <p className="text-xs text-slate-600 font-medium">
                    Kondwani and the KHOMA Creatives team will get back to you shortly at info@tumamw.com.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmitInquiry} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-extrabold text-slate-900">Your Full Name / Organization</label>
                    <input
                      type="text"
                      required
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="e.g. Chifundo Banda (SME Owner)"
                      className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 bg-slate-50 focus:bg-white focus:border-emerald-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-extrabold text-slate-900">Email Address</label>
                    <input
                      type="email"
                      required
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="you@business.mw"
                      className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 bg-slate-50 focus:bg-white focus:border-emerald-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-extrabold text-slate-900">Service Required</label>
                    <select
                      value={serviceType}
                      onChange={(e) => setServiceType(e.target.value)}
                      className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 bg-white focus:border-emerald-600 outline-none"
                    >
                      <option value="Branding & Visual Identity">Branding & Visual Identity</option>
                      <option value="Social Media Management">Social Media Management</option>
                      <option value="Event Organisation & Management">Event Organisation & Management</option>
                      <option value="Marketing Strategy & Campaign">Marketing Strategy & Campaign</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-extrabold text-slate-900">Project Brief & Goals</label>
                    <textarea
                      rows={4}
                      required
                      value={projectBrief}
                      onChange={(e) => setProjectBrief(e.target.value)}
                      placeholder="Describe your brand, goals, and what you would like KHOMA Creatives to assist you with..."
                      className="w-full rounded-2xl border border-slate-300 p-3.5 text-xs text-slate-900 bg-slate-50 focus:bg-white focus:border-emerald-600 outline-none resize-y"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-extrabold text-xs py-3.5 px-4 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Send className="h-4 w-4" />
                    <span>{isSubmitting ? 'Sending Inquiry…' : 'Submit Agency Inquiry'}</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
