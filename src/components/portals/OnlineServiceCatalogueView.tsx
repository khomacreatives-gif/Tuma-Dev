import React, { useState, useEffect, useCallback } from 'react';
import {
  Briefcase,
  Search,
  Star,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Award,
  PlusCircle,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { OnlineServiceService, ONLINE_SERVICE_CATEGORIES } from '../../services/onlineService.service';
import { OnlineServiceListing } from '../../types';

interface OnlineServiceCatalogueViewProps {
  onOpenApplyModal: () => void;
  onSelectListing: (listing: OnlineServiceListing) => void;
}

export const OnlineServiceCatalogueView: React.FC<OnlineServiceCatalogueViewProps> = ({
  onOpenApplyModal,
  onSelectListing,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [listings, setListings] = useState<OnlineServiceListing[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadListings = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await OnlineServiceService.getListings(selectedCategory);
      setListings(data);
    } catch (err) {
      setListings([]);
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load online service listings right now. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedCategory]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const filteredListings = listings.filter((item) => {
    const queryLower = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(queryLower) ||
      item.description.toLowerCase().includes(queryLower) ||
      item.providerName.toLowerCase().includes(queryLower)
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-slate-900 rounded-3xl p-8 md:p-12 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 bottom-0 opacity-10 translate-x-12 translate-y-12">
          <Briefcase className="w-96 h-96" />
        </div>
        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 bg-emerald-500/20 border border-emerald-400/30 px-3 py-1.5 rounded-full text-emerald-300 text-xs font-semibold tracking-wide uppercase">
            <ShieldCheck className="w-4 h-4" /> TUMA Professional Marketplace
          </div>
          <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight font-heading">
            TUMA Online Services
          </h1>
          <p className="text-slate-300 text-base md:text-lg leading-relaxed">
            Hire vetted Malawian professionals and digital experts for business plans, executive CVs, branding design, data analysis, and academic research support.
          </p>
          <div className="flex flex-wrap gap-4 pt-2">
            <button
              type="button"
              onClick={onOpenApplyModal}
              className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-6 py-3 rounded-xl shadow-lg transition flex items-center gap-2 cursor-pointer"
            >
              <PlusCircle className="w-5 h-5" /> Apply as Online Service Provider
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-400" />
          <input
            type="text"
            placeholder="Search services, skills, or providers..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-800 shadow-sm"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full pb-2 md:pb-0">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-slate-900 text-white shadow'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            All Categories
          </button>
          {ONLINE_SERVICE_CATEGORIES.map((cat) => (
            <button
              type="button"
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition flex items-center gap-2 cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-slate-900 text-white shadow'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {cat.title}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-slate-900 font-heading">
            {selectedCategory === 'all'
              ? 'All Professional Services'
              : ONLINE_SERVICE_CATEGORIES.find((c) => c.id === selectedCategory)?.title}
          </h2>
          {!loading && !loadError && (
            <span className="text-sm font-medium text-slate-500">
              {filteredListings.length} {filteredListings.length === 1 ? 'service available' : 'services available'}
            </span>
          )}
        </div>

        {loading ? (
          <div className="text-center py-16 text-slate-500">Loading professional services...</div>
        ) : loadError ? (
          <div className="bg-rose-50 rounded-2xl p-8 text-center border border-rose-200 space-y-3">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h3 className="text-base font-bold text-rose-900">Unable to load online services</h3>
            <p className="text-xs text-rose-800 max-w-md mx-auto">{loadError}</p>
            <button
              type="button"
              onClick={loadListings}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </button>
          </div>
        ) : filteredListings.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 shadow-sm space-y-4">
            <Award className="w-16 h-16 text-slate-300 mx-auto" />
            {listings.length === 0 ? (
              <>
                <h3 className="text-lg font-bold text-slate-800">No verified online services published yet.</h3>
                <p className="text-slate-500 max-w-md mx-auto text-sm">
                  Services appear here once a provider application is approved by TUMA operations and a listing is published.
                </p>
                <button
                  type="button"
                  onClick={onOpenApplyModal}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" /> Apply as Online Service Provider
                </button>
              </>
            ) : (
              <>
                <h3 className="text-lg font-bold text-slate-800">No matching online services found</h3>
                <p className="text-slate-500 max-w-md mx-auto text-sm">
                  Try adjusting your search terms or select a different service category.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredListings.map((listing) => (
              <div
                key={listing.id}
                onClick={() => onSelectListing(listing)}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between overflow-hidden group"
              >
                <div className="p-6 space-y-4">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="bg-emerald-50 text-emerald-800 px-2.5 py-1 rounded-lg">
                      {listing.categoryTitle}
                    </span>
                    <div className="flex items-center gap-1 text-amber-600">
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                      <span>{listing.providerRating || 5.0}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-bold text-slate-900 text-lg group-hover:text-emerald-600 transition line-clamp-2">
                      {listing.title}
                    </h3>
                    <p className="text-slate-600 text-sm line-clamp-2 leading-relaxed">
                      {listing.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-slate-500 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{listing.turnaroundTime}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{listing.revisionsIncluded} Revisions</span>
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    {listing.providerAvatarUrl ? (
                      <img src={listing.providerAvatarUrl} alt={listing.providerName} className="w-8 h-8 rounded-full object-cover border border-slate-200" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs">
                        {listing.providerName.charAt(0)}
                      </div>
                    )}
                    <span className="text-xs font-medium text-slate-700 truncate max-w-[110px]">
                      {listing.providerName}
                    </span>
                  </div>

                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wide">Starting at</div>
                    <div className="text-base font-extrabold text-slate-900">
                      K{listing.startingPriceMWK.toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 flex flex-col md:flex-row items-center gap-6">
        <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div className="space-y-1 text-center md:text-left">
          <h4 className="font-bold text-slate-900 text-base">TUMA Academic Integrity & Quality Guarantee</h4>
          <p className="text-slate-600 text-sm">
            All research guidance, tutoring, and professional writing services strictly adhere to ethical standards. TUMA prohibits academic dishonesty, ghostwriting of examinations, or credential fraud.
          </p>
        </div>
      </div>
    </div>
  );
};
