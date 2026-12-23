import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Info,
  Landmark,
  Languages,
  LifeBuoy,
  Send,
  Trees,
} from 'lucide-react';
import { PREVENTION_COPY, type ContentLang } from '../data/preventionData';
import { submitSuggestionViaApi } from '../services/apiService';
import { submitCommunitySuggestion } from '../services/firestoreService';

interface PreventionSolutionsPageProps {
  onBackToPortal: () => void;
  onNavigateToRegister: () => void;
}

const GROUP_ICONS = {
  structural: Landmark,
  natural: Trees,
  preparedness: LifeBuoy,
} as const;

export function PreventionSolutionsPage({
  onBackToPortal,
  onNavigateToRegister,
}: PreventionSolutionsPageProps) {
  const [lang, setLang] = useState<ContentLang>('en');
  const copy = PREVENTION_COPY[lang];
  const isBangla = lang === 'bn';

  // Community Suggestions ("Share Your Idea") Form State
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [idea, setIdea] = useState('');
  const [website, setWebsite] = useState(''); // Hidden honeypot field against bots
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmitIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const trimmedIdea = idea.trim();
    if (trimmedIdea.length < 20 || trimmedIdea.length > 1000) {
      setError(copy.form.errorShort);
      return;
    }

    setSubmitting(true);
    try {
      // 1. Validate, sanitize, check honeypot, and rate-limit (5/hr/IP) on server
      const res = await submitSuggestionViaApi({
        name: name.trim(),
        location: location.trim(),
        idea: trimmedIdea,
        website,
      });

      // 2. Only persist genuine non-bot submissions to insert-only Firestore collection
      if (!res.ignored && res.sanitized) {
        await submitCommunitySuggestion(res.sanitized);
      }

      setName('');
      setLocation('');
      setIdea('');
      setWebsite('');
      setSuccessMsg(copy.form.successMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.form.errorGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className={`w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-14 space-y-8 sm:space-y-12 ${
        isBangla ? 'font-bengali' : ''
      }`}
    >
      {/* Header & Honest Introduction */}
      <div className="space-y-4 pb-6 border-b border-stone-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToPortal}
            className="text-xs font-medium text-[#0e5a6d] hover:underline inline-flex items-center gap-1.5 py-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {isBangla ? 'মূল পোর্টালে ফিরে যান' : 'Back to Home'}
          </button>

          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
            className="px-3.5 py-2 min-h-[38px] text-xs font-medium text-stone-800 bg-white border border-stone-200 rounded-lg hover:bg-stone-100 inline-flex items-center gap-1.5 transition-colors"
          >
            <Languages className="w-3.5 h-3.5 text-[#0e5a6d]" />
            {isBangla ? 'Switch to English' : 'বাংলায় পড়ুন'}
          </button>
        </div>

        <div className="space-y-3 max-w-3xl">
          <p className="text-xs font-medium tracking-wide text-[#0e5a6d]">{copy.eyebrow}</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-stone-900 tracking-tight">
            {copy.heading}
          </h1>
          <p className="text-sm sm:text-base text-stone-700 leading-relaxed">{copy.intro}</p>
        </div>
      </div>

      {/* Three Groups of Prevention & Preparedness Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-stretch">
        {copy.groups.map((group) => {
          const Icon = GROUP_ICONS[group.id];
          return (
            <article
              key={group.id}
              className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 flex flex-col gap-5"
            >
              <div className="flex items-start gap-3 pb-4 border-b border-stone-100">
                <div className="w-10 h-10 rounded-lg bg-[#0e5a6d]/10 text-[#0e5a6d] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-semibold text-stone-900 leading-snug">
                    {group.title}
                  </h2>
                  <p className="text-xs text-stone-500 leading-relaxed">{group.subtitle}</p>
                </div>
              </div>

              <ul className="space-y-3.5 flex-1">
                {group.items.map((item) => (
                  <li key={item.title} className="space-y-1">
                    <div className="text-sm font-semibold text-stone-900 leading-snug">
                      {item.title}
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">{item.detail}</p>
                  </li>
                ))}
              </ul>

              {group.id === 'preparedness' && (
                <button
                  type="button"
                  onClick={onNavigateToRegister}
                  className="mt-auto w-full px-4 py-2.5 min-h-[42px] text-xs font-medium text-[#0e5a6d] bg-[#0e5a6d]/8 border border-[#0e5a6d]/20 rounded-lg hover:bg-[#0e5a6d]/15 transition-colors"
                >
                  {isBangla ? 'সতর্কবার্তার জন্য ফোন নিবন্ধন করুন' : 'Sign Up for Erosion Alerts'}
                </button>
              )}
            </article>
          );
        })}
      </div>

      {/* Closing Honest Guidance Note */}
      <div className="p-4 sm:p-5 rounded-xl bg-stone-100 border border-stone-200 flex items-start gap-3 text-sm text-stone-800">
        <Info className="w-5 h-5 text-[#0e5a6d] shrink-0 mt-0.5" />
        <p className="leading-relaxed font-medium">{copy.closingNote}</p>
      </div>

      {/* Community Suggestions Form ("Share Your Idea") */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start pt-4 border-t border-stone-200">
        <div className="lg:col-span-5 space-y-2.5">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900">
            {copy.form.title}
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">{copy.form.subtitle}</p>
          <p className="text-xs text-stone-500 leading-relaxed pt-1">{copy.form.privacyNote}</p>
        </div>

        <form
          onSubmit={handleSubmitIdea}
          className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-4"
        >
          {/* Honeypot field hidden from human visitors */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="suggestion-website">Website</label>
            <input
              id="suggestion-website"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="suggestion-name"
                className="block text-xs font-medium text-stone-700 mb-1"
              >
                {copy.form.nameLabel}
              </label>
              <input
                id="suggestion-name"
                type="text"
                maxLength={100}
                placeholder={copy.form.namePlaceholder}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
              />
            </div>

            <div>
              <label
                htmlFor="suggestion-location"
                className="block text-xs font-medium text-stone-700 mb-1"
              >
                {copy.form.locationLabel}
              </label>
              <input
                id="suggestion-location"
                type="text"
                maxLength={120}
                placeholder={copy.form.locationPlaceholder}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="suggestion-idea"
                className="text-xs font-medium text-stone-700"
              >
                {copy.form.ideaLabel} *
              </label>
              <span className="text-[11px] font-mono tabular-nums text-stone-400">
                {idea.trim().length}/1000
              </span>
            </div>
            <textarea
              id="suggestion-idea"
              required
              rows={4}
              minLength={20}
              maxLength={1000}
              placeholder={copy.form.ideaPlaceholder}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#c23b2b]/8 border border-[#c23b2b]/25 text-xs text-[#8f2418]">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-6 py-3 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Send className="w-4 h-4" />
            {submitting ? copy.form.submittingLabel : copy.form.submitLabel}
          </button>
        </form>
      </div>
    </section>
  );
}
