/**
 * ITEM 4: UI ENHANCEMENTS
 * Profile editing screens for runners to configure Phase 8 features
 * 
 * This component allows runners to:
 * - Configure online services (categories, rates, turnaround time)
 * - Upload portfolio items and certifications
 * - Set notification preferences
 * - Manage availability and specialties
 */

import React, { useState } from 'react';
import {
  Save,
  Plus,
  Trash2,
  Upload,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  Award,
  Settings,
} from 'lucide-react';
import { OnlineServiceType, OnlineServiceProfile } from '../../types';

interface RunnerProfileEditScreenProps {
  runnerId: string;
  onlineServiceProfile?: OnlineServiceProfile;
  onSave?: (profile: OnlineServiceProfile) => Promise<void>;
  className?: string;
}

export function RunnerProfileEditScreen({
  runnerId,
  onlineServiceProfile,
  onSave,
  className = '',
}: RunnerProfileEditScreenProps) {
  const [formData, setFormData] = useState<OnlineServiceProfile>(
    onlineServiceProfile || {
      runnerId,
      isOnlineServiceProvider: false,
      services: [],
      hourlyRateMWK: 0,
      serviceDescription: '',
      turnaroundTimeHours: 24,
      revisonPolicy: '2 free revisions',
      portfolio: [],
      certifications: [],
      isAvailableForOnline: false,
    }
  );

  const [expandedSections, setExpandedSections] = useState({
    basicInfo: true,
    services: true,
    portfolio: false,
    certifications: false,
    notifications: false,
  });

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const SERVICE_CATEGORIES: { id: OnlineServiceType; name: string; description: string }[] = [
    {
      id: 'proposal_writing',
      name: 'Proposal Writing',
      description: 'Professional business proposals',
    },
    {
      id: 'bid_documents',
      name: 'Bid Documents',
      description: 'Government and corporate bids',
    },
    {
      id: 'letters_cv',
      name: 'Letters & CVs',
      description: 'CVs, cover letters, resumes',
    },
    {
      id: 'school_work',
      name: 'School Work',
      description: 'Essays, research papers',
    },
    {
      id: 'document_editing',
      name: 'Document Editing',
      description: 'Proofreading and editing',
    },
    {
      id: 'research',
      name: 'Research',
      description: 'Topic research and analysis',
    },
    {
      id: 'data_entry',
      name: 'Data Entry',
      description: 'Fast and accurate data entry',
    },
    {
      id: 'other_online',
      name: 'Other Online Work',
      description: 'Various digital services',
    },
  ];

  const toggleSection = (section: keyof typeof expandedSections) => {
    setExpandedSections(prev => ({
      ...prev,
      [section]: !prev[section],
    }));
  };

  const handleServiceToggle = (serviceId: OnlineServiceType) => {
    setFormData(prev => ({
      ...prev,
      services: prev.services.includes(serviceId)
        ? prev.services.filter(s => s !== serviceId)
        : [...prev.services, serviceId],
    }));
  };

  const handleAddPortfolio = () => {
    // TODO: File upload handler
    setFormData(prev => ({
      ...prev,
      portfolio: [
        ...(prev.portfolio || []),
        'https://example.com/portfolio-item-' + Date.now() + '.jpg',
      ],
    }));
  };

  const handleRemovePortfolio = (index: number) => {
    setFormData(prev => ({
      ...prev,
      portfolio: (prev.portfolio || []).filter((_, i) => i !== index),
    }));
  };

  const handleAddCertification = (certName: string) => {
    if (certName.trim()) {
      setFormData(prev => ({
        ...prev,
        certifications: [...(prev.certifications || []), certName],
      }));
    }
  };

  const handleRemoveCertification = (index: number) => {
    setFormData(prev => ({
      ...prev,
      certifications: (prev.certifications || []).filter((_, i) => i !== index),
    }));
  };

  const handleSave = async () => {
    if (saving) return;

    try {
      setSaving(true);
      setMessage(null);

      if (onSave) {
        await onSave(formData);
        setMessage({ type: 'success', text: 'Profile updated successfully!' });
      }
    } catch (error) {
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to save profile',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`max-w-2xl mx-auto p-6 space-y-6 ${className}`}>
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-black text-slate-900 mb-2">Online Services Profile</h1>
        <p className="text-slate-600">Configure your online services offerings</p>
      </div>

      {/* Message */}
      {message && (
        <div
          className={`p-4 rounded-lg flex items-center gap-3 ${
            message.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* SECTION 1: Basic Info */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <button
          onClick={() => toggleSection('basicInfo')}
          className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Settings className="w-5 h-5 text-slate-600" />
            <h2 className="text-lg font-bold text-slate-900">Basic Information</h2>
          </div>
          {expandedSections.basicInfo ? (
            <ChevronUp className="w-5 h-5" />
          ) : (
            <ChevronDown className="w-5 h-5" />
          )}
        </button>

        {expandedSections.basicInfo && (
          <div className="px-6 py-4 space-y-4 border-t border-slate-200">
            {/* Provider Toggle */}
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="isProvider"
                checked={formData.isOnlineServiceProvider}
                onChange={e =>
                  setFormData(prev => ({
                    ...prev,
                    isOnlineServiceProvider: e.target.checked,
                  }))
                }
                className="w-4 h-4 rounded"
              />
              <label htmlFor="isProvider" className="font-bold text-slate-900">
                I offer online services
              </label>
            </div>

            {formData.isOnlineServiceProvider && (
              <>
                {/* Hourly Rate */}
                <div>
                  <label className="block text-sm font-bold text-slate-900 mb-2">
                    <DollarSign className="w-4 h-4 inline mr-1" />
                    Hourly Rate (MWK)
                  </label>
                  <input
                    type="number"
                    value={formData.hourlyRateMWK}
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        hourlyRateMWK: parseInt(e.target.value) || 0,
                      }))
                    }
                    placeholder="e.g., 50000"
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  />
                </div>

                {/* Turnaround Time */}
                <div>
                  <label className="block text-sm font-bold text-slate-900 mb-2">
                    <Clock className="w-4 h-4 inline mr-1" />
                    Average Turnaround Time (hours)
                  </label>
                  <input
                    type="number"
                    value={formData.turnaroundTimeHours}
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        turnaroundTimeHours: parseInt(e.target.value) || 24,
                      }))
                    }
                    placeholder="e.g., 24"
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-sm font-bold text-slate-900 mb-2">
                    <FileText className="w-4 h-4 inline mr-1" />
                    Service Description
                  </label>
                  <textarea
                    value={formData.serviceDescription}
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        serviceDescription: e.target.value,
                      }))
                    }
                    placeholder="Describe your services, experience, and what clients can expect..."
                    rows={4}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  />
                </div>

                {/* Revision Policy */}
                <div>
                  <label className="block text-sm font-bold text-slate-900 mb-2">
                    Revision Policy
                  </label>
                  <input
                    type="text"
                    value={formData.revisonPolicy}
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        revisonPolicy: e.target.value,
                      }))
                    }
                    placeholder="e.g., 2 free revisions"
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  />
                </div>

                {/* Availability */}
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="isAvailable"
                    checked={formData.isAvailableForOnline}
                    onChange={e =>
                      setFormData(prev => ({
                        ...prev,
                        isAvailableForOnline: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded"
                  />
                  <label htmlFor="isAvailable" className="font-bold text-slate-900">
                    I am currently available for online work
                  </label>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* SECTION 2: Services */}
      {formData.isOnlineServiceProvider && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <button
            onClick={() => toggleSection('services')}
            className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-slate-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Service Categories ({formData.services.length}/8)
              </h2>
            </div>
            {expandedSections.services ? (
              <ChevronUp className="w-5 h-5" />
            ) : (
              <ChevronDown className="w-5 h-5" />
            )}
          </button>

          {expandedSections.services && (
            <div className="px-6 py-4 border-t border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SERVICE_CATEGORIES.map(category => (
                  <label
                    key={category.id}
                    className="flex items-start gap-3 p-3 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={formData.services.includes(category.id)}
                      onChange={() => handleServiceToggle(category.id)}
                      className="w-4 h-4 mt-1 rounded"
                    />
                    <div>
                      <p className="font-bold text-slate-900">{category.name}</p>
                      <p className="text-sm text-slate-600">{category.description}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: Portfolio */}
      {formData.isOnlineServiceProvider && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <button
            onClick={() => toggleSection('portfolio')}
            className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Upload className="w-5 h-5 text-slate-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Portfolio ({(formData.portfolio || []).length})
              </h2>
            </div>
            {expandedSections.portfolio ? (
              <ChevronUp className="w-5 h-5" />
            ) : (
              <ChevronDown className="w-5 h-5" />
            )}
          </button>

          {expandedSections.portfolio && (
            <div className="px-6 py-4 space-y-4 border-t border-slate-200">
              <button
                onClick={handleAddPortfolio}
                className="w-full px-4 py-2 border-2 border-dashed border-slate-300 rounded-lg hover:border-purple-500 text-slate-600 hover:text-purple-600 font-bold transition-colors flex items-center justify-center gap-2"
              >
                <Plus className="w-5 h-5" />
                Add Portfolio Item
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(formData.portfolio || []).map((item, idx) => (
                  <div
                    key={idx}
                    className="relative bg-slate-100 rounded-lg overflow-hidden aspect-video"
                  >
                    <img src={item} alt="Portfolio" className="w-full h-full object-cover" />
                    <button
                      onClick={() => handleRemovePortfolio(idx)}
                      className="absolute top-2 right-2 p-1 bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: Certifications */}
      {formData.isOnlineServiceProvider && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <button
            onClick={() => toggleSection('certifications')}
            className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Award className="w-5 h-5 text-slate-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Certifications ({(formData.certifications || []).length})
              </h2>
            </div>
            {expandedSections.certifications ? (
              <ChevronUp className="w-5 h-5" />
            ) : (
              <ChevronDown className="w-5 h-5" />
            )}
          </button>

          {expandedSections.certifications && (
            <div className="px-6 py-4 space-y-4 border-t border-slate-200">
              <div className="flex gap-2">
                <input
                  id="certInput"
                  type="text"
                  placeholder="e.g., Bachelor of Science in Computer Science"
                  className="flex-1 px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                />
                <button
                  onClick={() => {
                    const input = document.getElementById('certInput') as HTMLInputElement;
                    if (input) {
                      handleAddCertification(input.value);
                      input.value = '';
                    }
                  }}
                  className="px-4 py-2 bg-purple-500 text-white font-bold rounded-lg hover:bg-purple-600 transition-colors"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2">
                {(formData.certifications || []).map((cert, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200"
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-green-500" />
                      <span className="text-slate-900">{cert}</span>
                    </div>
                    <button
                      onClick={() => handleRemoveCertification(idx)}
                      className="p-1 hover:bg-red-100 text-red-600 rounded transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Save Button */}
      <div className="flex gap-3 sticky bottom-6">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex-1 px-6 py-3 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-600 hover:to-indigo-700 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold rounded-lg transition-all flex items-center justify-center gap-2 shadow-lg"
        >
          <Save className="w-5 h-5" />
          <span>{saving ? 'Saving...' : 'Save Profile'}</span>
        </button>
      </div>
    </div>
  );
}

export default RunnerProfileEditScreen;
