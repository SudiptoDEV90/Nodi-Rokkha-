import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Plus, ShieldCheck, Trash2, Users, XCircle } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  BLUEPRINT_LIMITS,
  type CitizenRegistration,
  type ErosionZone,
  type PortalProfile,
} from '../types/nodi';
import {
  fetchMyCitizenRegistrations,
  submitCitizenRegistrationBatch,
  type CitizenRegistrationDraft,
} from '../services/firestoreService';

interface CitizenPortalSectionProps {
  user: User | null;
  portalProfile: PortalProfile | null;
  zones: ErosionZone[];
  zonesInDatabase: boolean;
  preselectedZoneId?: string;
  onOpenPortalAuth: (tab: 'login' | 'register') => void;
  onBackToPortal?: () => void;
}

const OCCUPATIONS = [
  'Farmer',
  'Fisherman',
  'Boatman',
  'Livestock Keeper',
  'Day Laborer',
  'Small Trader',
  'Teacher / Imam',
  'Homemaker',
  'Community Health Worker',
];

const RELATIONSHIPS = [
  'Neighbor / Char Resident (No Internet/Email)',
  'Family Member / Elder',
  'Volunteer Field Registration',
  'Self',
];

function maskNid(nid: string): string {
  if (nid.length <= 6) return nid;
  return `${nid.slice(0, 3)}••••${nid.slice(-3)}`;
}

export function CitizenPortalSection({
  user,
  portalProfile,
  zones,
  zonesInDatabase,
  preselectedZoneId,
  onOpenPortalAuth,
  onBackToPortal,
}: CitizenPortalSectionProps) {
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('+8801');
  const [nidNumber, setNidNumber] = useState('');
  const [occupation, setOccupation] = useState('Farmer');
  const [district, setDistrict] = useState(zones[0]?.district || 'Gaibandha');
  const [unionName, setUnionName] = useState('');
  const [householdSize, setHouseholdSize] = useState(4);
  const [zoneId, setZoneId] = useState(preselectedZoneId || zones[0]?.id || '');
  const [relationshipNote, setRelationshipNote] = useState(RELATIONSHIPS[0]);

  const [queuedPeople, setQueuedPeople] = useState<CitizenRegistrationDraft[]>([]);
  const [myRegistrations, setMyRegistrations] = useState<CitizenRegistration[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (preselectedZoneId) {
      setZoneId(preselectedZoneId);
      const found = zones.find((z) => z.id === preselectedZoneId);
      if (found) setDistrict(found.district);
    }
  }, [preselectedZoneId, zones]);

  useEffect(() => {
    if (!zoneId && zones[0]) {
      setZoneId(zones[0].id);
      setDistrict(zones[0].district);
    }
  }, [zoneId, zones]);

  useEffect(() => {
    if (!user) {
      setMyRegistrations([]);
      return;
    }
    fetchMyCitizenRegistrations()
      .then(setMyRegistrations)
      .catch(() => setMyRegistrations([]));
  }, [user]);

  const handleZoneChange = (newZoneId: string) => {
    setZoneId(newZoneId);
    const matched = zones.find((z) => z.id === newZoneId);
    if (matched) setDistrict(matched.district);
  };

  const buildCurrentDraft = (): CitizenRegistrationDraft | null => {
    if (!BLUEPRINT_LIMITS.PHONE_REGEX.test(phoneNumber.trim())) {
      setError('Enter a valid Bangladesh phone number (e.g. +8801712345678 or 01712345678).');
      return null;
    }
    if (!BLUEPRINT_LIMITS.NID_REGEX.test(nidNumber.trim())) {
      setError('National ID (NID) must be 10 to 17 numeric digits.');
      return null;
    }
    if (fullName.trim().length < 2 || unionName.trim().length < 2) {
      setError('Please enter full name and union / char village name.');
      return null;
    }

    return {
      registeredByName: portalProfile?.fullName || user?.displayName || 'Portal Helper',
      relationshipNote,
      fullName: fullName.trim(),
      phoneNumber: phoneNumber.trim(),
      nidNumber: nidNumber.trim(),
      occupation,
      district: district.trim(),
      unionName: unionName.trim(),
      householdSize,
      zoneId,
    };
  };

  const handleQueuePerson = () => {
    setError(null);
    setSuccessMsg(null);
    const draft = buildCurrentDraft();
    if (!draft) return;

    setQueuedPeople((prev) => [...prev, draft]);
    setFullName('');
    setPhoneNumber('+8801');
    setNidNumber('');
  };

  const handleSubmitAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!user) {
      onOpenPortalAuth('register');
      return;
    }
    if (!zonesInDatabase) {
      setError(
        'Live database zones have not been published yet. An administrator must initialize the baseline zones in Admin CMS first.',
      );
      return;
    }

    let entriesToSubmit = [...queuedPeople];
    // Include current form if user filled it out without clicking "+ Add Another"
    const hasCurrentFields = fullName.trim().length > 0 || nidNumber.trim().length > 0;
    if (hasCurrentFields || entriesToSubmit.length === 0) {
      const current = buildCurrentDraft();
      if (!current) return;
      entriesToSubmit.push(current);
    }

    setSubmitting(true);
    try {
      await submitCitizenRegistrationBatch(entriesToSubmit);
      setSuccessMsg(
        `Submitted ${entriesToSubmit.length} resident registration(s) for NID verification. Once approved by an administrator, you will receive an in-portal notification and their phone numbers will be added to the Bangla SMS early-warning database.`,
      );
      setQueuedPeople([]);
      setFullName('');
      setPhoneNumber('+8801');
      setNidNumber('');
      setUnionName('');
      const refreshed = await fetchMyCitizenRegistrations();
      setMyRegistrations(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="register"
      className={`w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 ${
        onBackToPortal ? 'py-8 sm:py-14 space-y-6' : 'py-10 sm:py-16 border-t border-stone-200'
      }`}
    >
      {onBackToPortal && (
        <div>
          <button
            type="button"
            onClick={onBackToPortal}
            className="text-xs font-medium text-[#0e5a6d] hover:underline inline-flex items-center gap-1.5 py-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Home
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-start">
        <div className="lg:col-span-5 space-y-5">
          <p className="text-xs font-medium tracking-wide text-stone-500">
            Community &amp; Volunteer Resident Registry · No Email Required for Villagers
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tracking-tight text-balance">
            Register riverside families and neighbors for Bangla SMS alerts
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Many families along the Jamuna, Padma, and Meghna do not have email or smartphones. Any
            registered Nodi Rokkha Portal member or volunteer can add multiple riverside residents
            here using their basic feature phone number, NID, and occupation.
          </p>

          <div className="space-y-4 pt-2 border-t border-stone-200 text-sm">
            <div>
              <div className="font-semibold text-stone-900">
                01. Add One or Multiple People in One Batch
              </div>
              <p className="text-xs text-stone-600 mt-0.5">
                Volunteers and helpers can queue multiple neighbors or household heads who lack
                internet access and submit them together.
              </p>
            </div>
            <div>
              <div className="font-semibold text-stone-900">
                02. Administrator NID Approval &amp; Portal Notification
              </div>
              <p className="text-xs text-stone-600 mt-0.5">
                When an admin approves each NID record, you receive an approval notification in your
                Nodi Rokkha Portal and their phone joins the active SMS list.
              </p>
            </div>
            <div>
              <div className="font-semibold text-stone-900">
                03. Direct Bangla SMS on Feature Phones
              </div>
              <p className="text-xs text-stone-600 mt-0.5">
                Approved residents do not need an app or internet—they receive direct Bangla SMS
                alerts tailored to their occupation.
              </p>
            </div>
          </div>

          {myRegistrations.length > 0 && (
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-900">
                <span>Residents You Registered ({myRegistrations.length})</span>
                <Users className="w-4 h-4 text-[#0e5a6d]" />
              </div>
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {myRegistrations.map((reg) => (
                  <div
                    key={reg.id}
                    className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-stone-900">{reg.fullName}</span>
                      {reg.verificationStatus === 'approved' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approved · SMS Active
                        </span>
                      ) : reg.verificationStatus === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-[#c23b2b]">
                          <XCircle className="w-3.5 h-3.5" />
                          Declined
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          Pending Admin Approval
                        </span>
                      )}
                    </div>
                    <div className="text-stone-600 font-mono tabular-nums">
                      {reg.phoneNumber} · NID {maskNid(reg.nidNumber)} · {reg.occupation}
                    </div>
                    <div className="text-stone-500">
                      {reg.unionName}, {reg.district} · {reg.relationshipNote}
                    </div>
                    {reg.adminNotes && (
                      <div className="text-stone-700 pt-1 border-t border-stone-200">
                        Reviewer note: {reg.adminNotes}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 md:p-8">
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-stone-200 mb-6">
            <div>
              <h3 className="font-display text-xl font-semibold text-stone-900">
                Multi-Person Riverside Resident Form
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Register yourself or add multiple neighbors &amp; community members without email.
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-[#0e5a6d] shrink-0" />
          </div>

          {!user ? (
            <div className="py-6 sm:py-8 text-center space-y-4">
              <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                Sign in or create a Nodi Rokkha Portal account to register riverside residents and
                receive approval notifications when they are added to the alert database.
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenPortalAuth('login')}
                  className="min-h-[44px] px-5 py-2.5 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] transition-colors"
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPortalAuth('register')}
                  className="min-h-[44px] px-5 py-2.5 text-sm font-medium text-stone-800 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200 transition-colors"
                >
                  Register / Volunteer
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitAll} className="space-y-4">
              {/* Queued Batch List */}
              {queuedPeople.length > 0 && (
                <div className="p-4 rounded-lg bg-[#0e5a6d]/6 border border-[#0e5a6d]/20 space-y-2">
                  <div className="text-xs font-semibold text-stone-900">
                    Batch Queue Ready to Submit ({queuedPeople.length} person/people)
                  </div>
                  <div className="divide-y divide-stone-200">
                    {queuedPeople.map((item, idx) => (
                      <div
                        key={`${item.nidNumber}-${idx}`}
                        className="py-2 flex items-center justify-between text-xs"
                      >
                        <span>
                          <strong>{item.fullName}</strong> ·{' '}
                          <span className="font-mono">{item.phoneNumber}</span> · NID{' '}
                          {maskNid(item.nidNumber)} ({item.occupation})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setQueuedPeople((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-stone-500 hover:text-[#c23b2b]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Riverbank Alert Zone
                  </label>
                  <select
                    value={zoneId}
                    onChange={(e) => handleZoneChange(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.district} — {z.name} ({z.riverName} River)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Resident Full Name
                  </label>
                  <input
                    type="text"
                    required={queuedPeople.length === 0}
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Md. Abdul Karim"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Resident Phone Number (for Bangla SMS)
                  </label>
                  <input
                    type="tel"
                    required={queuedPeople.length === 0}
                    maxLength={24}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+8801712345678"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm font-mono bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    National ID (NID · 10–17 Digits)
                  </label>
                  <input
                    type="text"
                    required={queuedPeople.length === 0}
                    inputMode="numeric"
                    maxLength={17}
                    value={nidNumber}
                    onChange={(e) => setNidNumber(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="1994321098765"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm font-mono bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Occupation
                  </label>
                  <select
                    value={occupation}
                    onChange={(e) => setOccupation(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  >
                    {OCCUPATIONS.map((occ) => (
                      <option key={occ} value={occ}>
                        {occ}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">District</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Union / Char Village
                  </label>
                  <input
                    type="text"
                    required={queuedPeople.length === 0}
                    maxLength={100}
                    value={unionName}
                    onChange={(e) => setUnionName(e.target.value)}
                    placeholder="e.g. Kamarjani Union, Ward 4"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Household Members
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={householdSize}
                    onChange={(e) => setHouseholdSize(Number(e.target.value) || 1)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Registered By / Relationship
                  </label>
                  <select
                    value={relationshipNote}
                    onChange={(e) => setRelationshipNote(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  >
                    {RELATIONSHIPS.map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-[#c23b2b]/8 border border-[#c23b2b]/25 text-xs text-[#8f2418]">
                  {error}
                </div>
              )}
              {successMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {successMsg}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleQueuePerson}
                  className="min-h-[44px] px-4 py-3 text-sm font-medium text-stone-800 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Add Another Person to Batch
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[44px] px-5 py-3 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50 transition-colors"
                >
                  {submitting
                    ? 'Submitting for Verification...'
                    : queuedPeople.length > 0
                      ? `Submit Batch (${queuedPeople.length + (fullName.trim() ? 1 : 0)} Residents)`
                      : 'Submit for NID Verification'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
