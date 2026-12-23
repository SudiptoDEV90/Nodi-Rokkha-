import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Calendar, MapPin, Users } from 'lucide-react';
import type { CommunityEvent } from '../types/nodi';
import { BLUEPRINT_LIMITS } from '../types/nodi';
import { registerForCommunityEvent } from '../services/firestoreService';

interface VolunteerEventsSectionProps {
  user: User | null;
  events: CommunityEvent[];
  eventsInDatabase: boolean;
  onRequestSignIn: () => Promise<void>;
}

const VOLUNTEER_ROLES = [
  'Embankment Sandbagging',
  'Boat Evacuation Crew',
  'Relief Kit Packing',
  'Community First Aid',
  'Bangla SMS Outreach',
];

export function VolunteerEventsSection({
  user,
  events,
  eventsInDatabase,
  onRequestSignIn,
}: VolunteerEventsSectionProps) {
  const [selectedEvent, setSelectedEvent] = useState<CommunityEvent | null>(null);
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [phoneNumber, setPhoneNumber] = useState('+8801');
  const [rolePreference, setRolePreference] = useState(VOLUNTEER_ROLES[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const handleOpenJoin = async (evt: CommunityEvent) => {
    setError(null);
    setSuccessMsg(null);
    if (!user) {
      await onRequestSignIn();
      return;
    }
    setFullName(user.displayName || '');
    setSelectedEvent(evt);
  };

  const handleSubmitVolunteer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setError(null);

    if (!eventsInDatabase) {
      setError('Admin must publish baseline events to the live database first.');
      return;
    }
    if (!BLUEPRINT_LIMITS.PHONE_REGEX.test(phoneNumber.trim())) {
      setError('Please enter a valid contact phone number.');
      return;
    }

    setSubmitting(true);
    try {
      await registerForCommunityEvent({
        eventId: selectedEvent.id,
        fullName,
        phoneNumber,
        rolePreference,
      });
      setSuccessMsg(`You are registered for "${selectedEvent.title}". Thank you for serving.`);
      setSelectedEvent(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register for event.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="volunteers" className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 border-t border-stone-200">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center pb-8 sm:pb-10 border-b border-stone-200">
        <div className="lg:col-span-7 space-y-3">
          <p className="text-xs font-medium tracking-wide text-stone-500">
            Volunteer Mobilization &amp; Community Preparedness
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tracking-tight text-balance">
            Organize sandbagging drives, boat evacuation drills, and relief camps
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed max-w-2xl">
            Early warning saves lives when communities know how to act in the critical 24-hour
            window. Join local volunteer teams coordinated by Union Parishad officials and disaster
            response leads.
          </p>
        </div>
        <div className="lg:col-span-5">
          <div className="rounded-xl overflow-hidden border border-stone-200 bg-white">
            {!imgError ? (
              <img
                src="/src/assets/images/community_sandbag_relief_1797425574791.jpg"
                alt="Bangladeshi community volunteers stacking protective sandbags and loading relief boats"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-48 object-cover"
              />
            ) : (
              <div className="w-full h-48 bg-stone-100 flex items-center justify-center">
                <Users className="w-8 h-8 text-[#0e5a6d]" />
              </div>
            )}
          </div>
        </div>
      </div>

      {successMsg && (
        <div className="mt-6 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {successMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 mt-6 sm:mt-8">
        {events.map((evt) => {
          const pct = Math.min(100, Math.round((evt.registeredCount / Math.max(1, evt.capacity)) * 100));
          const isFull = evt.registeredCount >= evt.capacity || evt.status === 'completed';
          return (
            <div
              key={evt.id}
              className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="text-xs text-stone-500">
                  {evt.category} · {evt.district} · <span className="capitalize">{evt.status}</span>
                </div>
                <h3 className="font-display text-xl font-semibold text-stone-900">{evt.title}</h3>
                <p className="text-xs text-stone-600 leading-relaxed">{evt.description}</p>

                <div className="space-y-1.5 pt-2 text-xs text-stone-600">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-[#0e5a6d] shrink-0" />
                    <span>{evt.eventDate}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[#0e5a6d] shrink-0" />
                    <span>{evt.location}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-stone-100">
                <div>
                  <div className="flex justify-between text-xs text-stone-600 mb-1">
                    <span>Volunteers Registered</span>
                    <span className="font-mono tabular-nums font-medium text-stone-900">
                      {evt.registeredCount} / {evt.capacity}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0e5a6d] rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isFull}
                  onClick={() => handleOpenJoin(evt)}
                  className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:bg-stone-300 disabled:text-stone-600 transition-colors"
                >
                  {isFull ? 'Roster Full' : 'Join as Volunteer'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline Event Sign-Up Modal (Mobile Bottom Sheet -> Desktop Dialog) */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-stone-950/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-stone-200 rounded-t-2xl sm:rounded-xl max-w-md w-full p-5 sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto pb-safe">
            <div className="w-10 h-1 bg-stone-300 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-semibold text-stone-900">
                  Volunteer Sign-Up
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">{selectedEvent.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="text-xs text-stone-500 hover:text-stone-900 px-3 py-2 min-h-[40px]"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSubmitVolunteer} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  required
                  maxLength={24}
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+8801712345678"
                  className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm font-mono bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Volunteer Role
                </label>
                <select
                  value={rolePreference}
                  onChange={(e) => setRolePreference(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                >
                  {VOLUNTEER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-[#c23b2b]/8 border border-[#c23b2b]/25 text-xs text-[#8f2418]">
                  {error}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 rounded-lg hover:bg-stone-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[44px] px-4 py-2 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50"
                >
                  {submitting ? 'Confirming...' : 'Confirm Volunteer Slot'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
