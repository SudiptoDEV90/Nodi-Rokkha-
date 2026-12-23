import { useState } from 'react';
import { AlertTriangle, MapPin, Satellite, Send } from 'lucide-react';
import type { AlertLog, ErosionZone } from '../types/nodi';
import { BangladeshErosionMap } from './BangladeshErosionMap';
import { askObservatoryAi } from '../services/apiService';

interface ObservatorySectionProps {
  zones: ErosionZone[];
  alertLogs: AlertLog[];
  onNavigateToRegister: (zoneId: string) => void;
  onNavigateToDonate: (district: string) => void;
}

const SEVERITY_LABELS: Record<string, { label: string; textClass: string }> = {
  critical: { label: 'Critical Override', textClass: 'text-[#c23b2b]' },
  high: { label: 'High Risk', textClass: 'text-amber-700' },
  moderate: { label: 'Moderate Watch', textClass: 'text-[#0e5a6d]' },
  monitored: { label: 'Monitored', textClass: 'text-stone-600' },
};

export function ObservatorySection({
  zones,
  alertLogs,
  onNavigateToRegister,
  onNavigateToDonate,
}: ObservatorySectionProps) {
  const [basinFilter, setBasinFilter] = useState<string>('All');
  const [selectedId, setSelectedId] = useState<string>(zones[0]?.id || '');
  const [question, setQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [satImgError, setSatImgError] = useState(false);

  const basins = ['All', ...Array.from(new Set(zones.map((z) => z.riverName)))];
  const filteredZones =
    basinFilter === 'All' ? zones : zones.filter((z) => z.riverName === basinFilter);

  const activeZone =
    filteredZones.find((z) => z.id === selectedId) || filteredZones[0] || zones[0];

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await askObservatoryAi(question, zones);
      setAiAnswer(res.answer);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Could not fetch observatory analysis.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <section id="observatory" className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6 pb-6 sm:pb-8 border-b border-stone-200">
        <div>
          <p className="text-xs font-medium tracking-wide text-stone-500 mb-1.5 sm:mb-2">
            Bangladesh Riverbank Erosion Observatory · Sentinel-2 &amp; CEGIS Forecasts
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tracking-tight text-balance">
            Where erosion occurs, when it strikes, and current ground conditions
          </h2>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg overflow-x-auto no-scrollbar max-w-full shrink-0">
          {basins.map((basin) => (
            <button
              key={basin}
              type="button"
              onClick={() => {
                setBasinFilter(basin);
                const first = (basin === 'All' ? zones : zones.filter((z) => z.riverName === basin))[0];
                if (first) setSelectedId(first.id);
              }}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                basinFilter === basin
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {basin === 'All' ? 'All Basins' : `${basin} Basin`}
            </button>
          ))}
        </div>
      </div>

      {/* Main Map + Selected Zone Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 mt-6 sm:mt-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col gap-4">
          <BangladeshErosionMap
            zones={filteredZones}
            selectedZoneId={activeZone?.id || ''}
            onSelectZone={(z) => setSelectedId(z.id)}
          />

          {/* Historical & Forecast Location List (Mobile Cards + Desktop Table) */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-stone-900">
                Tracked Erosion Corridors ({filteredZones.length})
              </span>
              <span className="text-xs text-stone-500">Tap to inspect</span>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-stone-100">
              {filteredZones.map((zone) => {
                const isActive = activeZone?.id === zone.id;
                const sev = SEVERITY_LABELS[zone.severity] || SEVERITY_LABELS.monitored;
                return (
                  <button
                    key={zone.id}
                    type="button"
                    onClick={() => setSelectedId(zone.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors flex items-center justify-between gap-3 active:bg-stone-100 ${
                      isActive ? 'bg-[#0e5a6d]/6' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-stone-900 truncate">{zone.name}</div>
                      <div className="text-xs text-stone-500 mt-0.5">
                        {zone.district} · {zone.riverName} · {zone.timeframe}
                      </div>
                      <div className={`text-[11px] font-medium mt-0.5 ${sev.textClass}`}>
                        {sev.label} · {zone.hectaresAtRisk} ha
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-sm font-semibold text-stone-900 shrink-0">
                      {zone.hybridScore}/100
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-xs text-stone-500 bg-stone-50/70">
                    <th className="py-2.5 px-4 font-medium">Location &amp; River</th>
                    <th className="py-2.5 px-4 font-medium">Timeframe</th>
                    <th className="py-2.5 px-4 font-medium text-right">Land at Risk</th>
                    <th className="py-2.5 px-4 font-medium text-right">Hybrid Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredZones.map((zone) => {
                    const isActive = activeZone?.id === zone.id;
                    const sev = SEVERITY_LABELS[zone.severity] || SEVERITY_LABELS.monitored;
                    return (
                      <tr
                        key={zone.id}
                        onClick={() => setSelectedId(zone.id)}
                        className={`cursor-pointer transition-colors ${
                          isActive ? 'bg-[#0e5a6d]/5' : 'hover:bg-stone-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-stone-900">{zone.name}</div>
                          <div className="text-xs text-stone-500">
                            {zone.district} · {zone.riverName} River ·{' '}
                            <span className={`font-medium ${sev.textClass}`}>{sev.label}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-stone-600">{zone.timeframe}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-800">
                          {zone.hectaresAtRisk} ha
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-stone-900">
                          {zone.hybridScore}/100
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column: Detailed Condition Dossier + Sentinel-2 Preview */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {activeZone ? (
            <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 flex flex-col gap-5">
              <div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 mb-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#0e5a6d]" />
                  <span>
                    {activeZone.upazila}, {activeZone.district}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeZone.riverName} Basin</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {activeZone.latitude.toFixed(2)}°N, {activeZone.longitude.toFixed(2)}°E
                  </span>
                </div>
                <h3 className="font-display text-2xl font-semibold text-stone-900">
                  {activeZone.name}
                </h3>
                <p className="text-xs text-stone-500 mt-1">
                  Timeframe: {activeZone.timeframe} · Sentinel-2 pass: {activeZone.satellitePassDate}
                </p>
              </div>

              {activeZone.safetyOverride && (
                <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#c23b2b]/8 border border-[#c23b2b]/25 text-xs text-[#8f2418]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#c23b2b]" />
                  <div>
                    <span className="font-semibold">Safety Override Active:</span> Severe physical
                    riverbank retreat detected in Sentinel-2 imagery. Automated warning threshold
                    locked high so no family is under-warned.
                  </div>
                </div>
              )}

              <p className="text-sm text-stone-700 leading-relaxed">{activeZone.conditionSummary}</p>

              <div className="grid grid-cols-3 gap-4 py-4 border-y border-stone-200">
                <div>
                  <div className="text-xs text-stone-500">Physical Score</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-stone-900 mt-0.5">
                    {activeZone.physicalScore}
                    <span className="text-xs font-normal text-stone-400">/100</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-stone-500">ML Risk Layer</div>
                  <div className="font-mono tabular-nums text-xl font-semibold text-stone-900 mt-0.5">
                    {activeZone.mlRiskScore}
                    <span className="text-xs font-normal text-stone-400">/100</span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-stone-500">Hybrid Final</div>
                  <div
                    className={`font-mono tabular-nums text-xl font-semibold mt-0.5 ${
                      activeZone.hybridScore >= 80 ? 'text-[#c23b2b]' : 'text-[#0e5a6d]'
                    }`}
                  >
                    {activeZone.hybridScore}
                    <span className="text-xs font-normal text-stone-400">/100</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-stone-500">Land Threatened</div>
                  <div className="font-mono tabular-nums font-semibold text-stone-900">
                    {activeZone.hectaresAtRisk.toLocaleString()} hectares
                  </div>
                </div>
                <div>
                  <div className="text-xs text-stone-500">Households at Risk</div>
                  <div className="font-mono tabular-nums font-semibold text-stone-900">
                    {activeZone.affectedFamilies.toLocaleString()} families
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-xs text-stone-500">Critical Infrastructure</div>
                  <div className="text-stone-800 mt-0.5">{activeZone.infrastructureNotes}</div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigateToRegister(activeZone.id)}
                  className="flex-1 min-h-[44px] px-4 py-2.5 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] transition-colors whitespace-nowrap"
                >
                  Register Phone for Alerts
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateToDonate(activeZone.district)}
                  className="min-h-[44px] px-4 py-2.5 text-sm font-medium text-stone-800 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200 transition-colors whitespace-nowrap"
                >
                  Send Aid to {activeZone.district}
                </button>
              </div>
            </div>
          ) : null}

          {/* Sentinel-2 Earth Observation Visual */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            {!satImgError ? (
              <img
                src="/src/assets/images/sentinel_satellite_delta_1797425575709.jpg"
                alt="Sentinel-2 multispectral river delta observation of the Jamuna-Brahmaputra channels"
                referrerPolicy="no-referrer"
                onError={() => setSatImgError(true)}
                className="w-full h-44 object-cover"
              />
            ) : (
              <div className="w-full h-44 bg-gradient-to-br from-[#0e5a6d]/15 to-stone-200 flex items-center justify-center">
                <Satellite className="w-8 h-8 text-[#0e5a6d]" />
              </div>
            )}
            <div className="p-4">
              <div className="text-xs font-medium text-stone-500">
                Sentinel-2 NDWI Waterline Tracking · Google Earth Engine
              </div>
              <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                Free 10m multispectral satellite passes compare bank retreat every 5 days, feeding
                the hybrid physical + ML model before generating Bangla SMS alerts.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Gemini Observatory AI Inquiry + Recent Dispatched Bangla Advisories */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 mt-8 sm:mt-10 pt-8 sm:pt-10 border-t border-stone-200">
        <div className="lg:col-span-6 bg-white border border-stone-200 rounded-xl p-4 sm:p-6">
          <h3 className="font-display text-xl font-semibold text-stone-900">
            Ask the Erosion Observatory Analyst
          </h3>
          <p className="text-xs text-stone-500 mt-1 mb-4">
            Query live zone records, CEGIS 2026 Gaibandha impact counts, or riverside preparedness
            guidance powered by Gemini.
          </p>
          <form onSubmit={handleAskAi} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. What is the condition in Gaibandha and how should farmers prepare?"
              className="flex-1 min-h-[44px] px-3.5 py-2 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
              maxLength={400}
            />
            <button
              type="submit"
              disabled={aiLoading || question.trim().length < 3}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {aiLoading ? 'Analyzing...' : 'Ask'}
            </button>
          </form>

          {aiError && (
            <p className="mt-3 text-xs text-[#c23b2b] bg-[#c23b2b]/8 px-3 py-2 rounded-lg">
              {aiError}
            </p>
          )}
          {aiAnswer && (
            <div className="mt-4 p-4 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-800 leading-relaxed whitespace-pre-line">
              {aiAnswer}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-stone-200 rounded-xl p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-xl font-semibold text-stone-900">
              Recent Bangla SMS Advisories
            </h3>
            <span className="text-xs text-stone-500 font-mono tabular-nums">
              {alertLogs.length} logged
            </span>
          </div>

          {alertLogs.length === 0 ? (
            <p className="text-sm text-stone-500 leading-relaxed">
              No live SMS dispatches logged yet. Administrators can generate and broadcast Bangla
              early warnings to verified riverside phones from the Admin CMS.
            </p>
          ) : (
            <div className="space-y-4 max-h-64 overflow-y-auto pr-1">
              {alertLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="pb-3 border-b border-stone-100 last:border-b-0">
                  <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
                    <span className="font-medium text-stone-900">{log.zoneName}</span>
                    <span className="font-mono tabular-nums">
                      {log.recipientCount} verified phones · {log.severity.toUpperCase()}
                    </span>
                  </div>
                  <p className="font-bengali text-sm text-stone-900 leading-relaxed">
                    {log.banglaMessage}
                  </p>
                  <p className="text-xs text-stone-500 mt-1">{log.englishSummary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
