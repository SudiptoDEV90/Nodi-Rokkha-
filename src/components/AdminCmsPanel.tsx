import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  Database,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Send,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  CitizenRegistration,
  CommunityEvent,
  CommunitySuggestion,
  CommunitySuggestionStatus,
  DonationRecord,
  ErosionZone,
  EventCategory,
  EventVolunteer,
  ImpactMilestone,
  PortalProfile,
  RiverConditionModerationStatus,
  RiverConditionPost,
  SeverityLevel,
  SiteConfig,
  SituationReport,
  SituationReportStatus,
  VerificationStatus,
} from '../types/nodi';
import { BLUEPRINT_LIMITS } from '../types/nodi';
import {
  createCommunityEvent,
  createImpactMilestone,
  deleteCitizenRegistration,
  deleteCommunityEvent,
  deleteCommunitySuggestionAdmin,
  deleteErosionZone,
  deleteImpactMilestone,
  deleteRiverConditionPost,
  deleteSituationReportAdmin,
  fetchEventVolunteersAdmin,
  logDispatchedAlert,
  reviewCommunitySuggestionAdmin,
  reviewRiverConditionAdmin,
  reviewVolunteerProfileAdmin,
  saveSiteConfig,
  seedBaselineDatabase,
  submitCitizenRegistrationBatch,
  subscribeAllCitizensAdmin,
  subscribeAllPortalProfilesAdmin,
  subscribeAllRiverConditionsAdmin,
  subscribeCommunitySuggestionsAdmin,
  subscribeSituationReportsAdmin,
  updateCitizenVerification,
  updateDonationAllocation,
  updateSituationReportStatusAdmin,
  updateVolunteerAttendance,
  upsertErosionZone,
} from '../services/firestoreService';
import {
  dispatchSmsToRecipients,
  fetchAutoSmsStatus,
  generateEarlyWarningAlert,
  syncAutoSmsRecipients,
  type AutoSmsStatusResponse,
} from '../services/apiService';
import { ModelEarthEngineTab } from './ModelEarthEngineTab';

interface AdminCmsPanelProps {
  user: User | null;
  isAdmin: boolean;
  siteConfig: SiteConfig;
  zones: ErosionZone[];
  zonesInDatabase: boolean;
  donations: DonationRecord[];
  milestones: ImpactMilestone[];
  events: CommunityEvent[];
  onAdminSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onBackToPortal: () => void;
  onSiteConfigUpdated: () => Promise<void>;
}

type AdminTab =
  | 'alerts'
  | 'model'
  | 'citizens'
  | 'volunteers'
  | 'riverConditions'
  | 'reports'
  | 'suggestions'
  | 'zones'
  | 'cms'
  | 'operations';

const OCCUPATION_FILTERS = ['Farmer', 'Fisherman', 'Boatman', 'Livestock Keeper', 'Day Laborer'];

export function AdminCmsPanel({
  user,
  isAdmin,
  siteConfig,
  zones,
  zonesInDatabase,
  donations,
  milestones,
  events,
  onAdminSignIn,
  onSignOut,
  onBackToPortal,
  onSiteConfigUpdated,
}: AdminCmsPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('alerts');
  const [citizens, setCitizens] = useState<CitizenRegistration[]>([]);
  const [portalProfiles, setPortalProfiles] = useState<PortalProfile[]>([]);
  const [situationReports, setSituationReports] = useState<SituationReport[]>([]);
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [riverConditions, setRiverConditions] = useState<RiverConditionPost[]>([]);
  const [rcNotes, setRcNotes] = useState<Record<string, string>>({});
  const [rcFilter, setRcFilter] = useState<'all' | RiverConditionModerationStatus>('all');
  const [suggestions, setSuggestions] = useState<CommunitySuggestion[]>([]);
  const [suggestionNotes, setSuggestionNotes] = useState<Record<string, string>>({});
  const [suggestionFilter, setSuggestionFilter] = useState<'all' | CommunitySuggestionStatus>(
    'all',
  );
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [citizenFilter, setCitizenFilter] = useState<'all' | VerificationStatus>('all');
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // --- Tab 1: AI Early Warning & SMS Dispatch ---
  const [selectedZoneId, setSelectedZoneId] = useState<string>(zones[0]?.id || '');
  const [targetOccupations, setTargetOccupations] = useState<string[]>([]);
  const [aiDrafting, setAiDrafting] = useState(false);
  const [smsSending, setSmsSending] = useState(false);
  const [sendingRecipientId, setSendingRecipientId] = useState<string | null>(null);
  const [showAllApprovedResidents, setShowAllApprovedResidents] = useState(false);
  const [autoSmsStatus, setAutoSmsStatus] = useState<AutoSmsStatusResponse | null>(null);
  const [loadingAutoSms, setLoadingAutoSms] = useState(false);
  const [draftedAlert, setDraftedAlert] = useState<{
    hybridRiskScore: number;
    severity: 'critical' | 'high' | 'moderate';
    recommendedAction: string;
    banglaSms: string;
    englishSummary: string;
    ivrVoiceScriptBangla: string;
    modelUsed: string;
  } | null>(null);
  const [smsReceipts, setSmsReceipts] = useState<
    Array<{
      recipientId: string;
      fullName: string;
      maskedPhone: string;
      occupation: string;
      status: string;
      providerSid?: string;
      error?: string;
    }>
  >([]);

  // --- Tab 2: Add Verified Citizen Manually ---
  const [newCitizen, setNewCitizen] = useState({
    fullName: '',
    phoneNumber: '+8801',
    nidNumber: '',
    occupation: 'Farmer',
    district: zones[0]?.district || 'Gaibandha',
    unionName: '',
    householdSize: 4,
    zoneId: zones[0]?.id || '',
  });
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [volunteerNotes, setVolunteerNotes] = useState<Record<string, string>>({});

  // --- Tab 3: Erosion Zone Editor ---
  const [editingZone, setEditingZone] = useState<Omit<ErosionZone, 'updatedAt'>>({
    id: '',
    name: '',
    district: 'Gaibandha',
    upazila: '',
    riverName: 'Jamuna',
    timeframe: 'Monsoon 2026',
    conditionSummary: '',
    severity: 'high',
    physicalScore: 70,
    mlRiskScore: 70,
    hybridScore: 70,
    safetyOverride: false,
    hectaresAtRisk: 50,
    affectedFamilies: 250,
    infrastructureNotes: '',
    latitude: 25.1956,
    longitude: 89.6228,
    satellitePassDate: '2026-06-15',
  });

  // --- Tab 4: Site CMS ---
  const [cmsForm, setCmsForm] = useState<Omit<SiteConfig, 'id' | 'updatedAt' | 'updatedBy'>>({
    siteName: siteConfig.siteName,
    heroHeadline: siteConfig.heroHeadline,
    heroSubheadline: siteConfig.heroSubheadline,
    missionStatement: siteConfig.missionStatement,
    emergencyHotline: siteConfig.emergencyHotline,
    alertBannerText: siteConfig.alertBannerText,
    alertBannerActive: siteConfig.alertBannerActive,
    donationGoalBdt: siteConfig.donationGoalBdt,
    smsGatewayMode: siteConfig.smsGatewayMode,
  });

  // --- Tab 5: Donations, Milestones & Events ---
  const [allocationNotes, setAllocationNotes] = useState<Record<string, string>>({});
  const [newMilestone, setNewMilestone] = useState({
    title: '',
    district: 'Gaibandha',
    category: 'Emergency Food',
    amountDisbursedBdt: 50000,
    familiesAssisted: 60,
    summary: '',
  });
  const [newEvent, setNewEvent] = useState({
    title: '',
    district: 'Gaibandha',
    location: '',
    eventDate: '2026-08-15 · 09:00 AM',
    category: 'Sandbagging' as EventCategory,
    description: '',
    capacity: 50,
    status: 'upcoming' as 'upcoming' | 'ongoing' | 'completed',
  });
  const [inspectedEventId, setInspectedEventId] = useState<string | null>(null);
  const [eventVolunteers, setEventVolunteers] = useState<EventVolunteer[]>([]);

  useEffect(() => {
    setCmsForm({
      siteName: siteConfig.siteName,
      heroHeadline: siteConfig.heroHeadline,
      heroSubheadline: siteConfig.heroSubheadline,
      missionStatement: siteConfig.missionStatement,
      emergencyHotline: siteConfig.emergencyHotline,
      alertBannerText: siteConfig.alertBannerText,
      alertBannerActive: siteConfig.alertBannerActive,
      donationGoalBdt: siteConfig.donationGoalBdt,
      smsGatewayMode: siteConfig.smsGatewayMode,
    });
  }, [siteConfig]);

  useEffect(() => {
    if (!selectedZoneId && zones[0]) {
      setSelectedZoneId(zones[0].id);
    }
  }, [selectedZoneId, zones]);

  useEffect(() => {
    if (!user || !isAdmin) {
      setCitizens([]);
      setPortalProfiles([]);
      setSituationReports([]);
      setRiverConditions([]);
      setSuggestions([]);
      return;
    }
    const unsubCitizens = subscribeAllCitizensAdmin(setCitizens);
    const unsubProfiles = subscribeAllPortalProfilesAdmin(setPortalProfiles);
    const unsubReports = subscribeSituationReportsAdmin(setSituationReports);
    const unsubRiverConditions = subscribeAllRiverConditionsAdmin(setRiverConditions);
    const unsubSuggestions = subscribeCommunitySuggestionsAdmin(setSuggestions);
    return () => {
      unsubCitizens();
      unsubProfiles();
      unsubReports();
      unsubRiverConditions();
      unsubSuggestions();
    };
  }, [user, isAdmin]);

  // Keep server-side approved directory updated so background model runs can auto-text critical sites offline
  useEffect(() => {
    if (!user || !isAdmin) return;
    const approved = citizens
      .filter((c) => c.verificationStatus === 'approved')
      .map((c) => ({
        id: c.id,
        fullName: c.fullName,
        phoneNumber: c.phoneNumber,
        occupation: c.occupation,
        district: c.district,
        zoneId: c.zoneId,
      }));
    const timer = setTimeout(() => {
      void syncAutoSmsRecipients(approved).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [user, isAdmin, citizens]);

  const loadAutoSmsHistory = async () => {
    if (!user || !isAdmin) return;
    setLoadingAutoSms(true);
    try {
      const data = await fetchAutoSmsStatus();
      setAutoSmsStatus(data);
    } catch {
      // Leave previous state if transiently unavailable
    } finally {
      setLoadingAutoSms(false);
    }
  };

  useEffect(() => {
    if (user && isAdmin && activeTab === 'alerts') {
      void loadAutoSmsHistory();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isAdmin, activeTab]);

  // Dedicated Admin CMS Login Gate (separated from public portal accounts)
  if (!user) {
    return (
      <section className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-20">
        <div className="max-w-lg mx-auto bg-white border border-stone-200 rounded-xl p-6 sm:p-8 text-center space-y-4">
          <Shield className="w-9 h-9 text-[#0e5a6d] mx-auto" />
          <h2 className="font-display text-2xl font-semibold text-stone-900">
            Administrator CMS Login
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            This secure console is restricted to authorized Nodi Rokkha administrators. Portal
            user and volunteer accounts cannot access this console.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 pt-2 justify-center">
            <button
              type="button"
              onClick={onBackToPortal}
              className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-stone-700 bg-stone-100 rounded-lg hover:bg-stone-200 inline-flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Portal
            </button>
            <button
              type="button"
              onClick={onAdminSignIn}
              className="px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655]"
            >
              Sign In as Administrator
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-20">
        <div className="max-w-lg mx-auto bg-white border border-stone-200 rounded-xl p-6 sm:p-8 text-center space-y-4">
          <Shield className="w-9 h-9 text-[#c23b2b] mx-auto" />
          <h2 className="font-display text-2xl font-semibold text-stone-900">
            Admin Access Restricted
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            You are currently signed in to the public portal as{' '}
            <span className="font-mono text-stone-900 break-all">{user.email}</span>. Registered
            portal user and volunteer accounts are not permitted to access the Admin CMS.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 pt-2 justify-center">
            <button
              type="button"
              onClick={onBackToPortal}
              className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-stone-700 bg-stone-100 rounded-lg hover:bg-stone-200 inline-flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Return to Portal
            </button>
            <button
              type="button"
              onClick={async () => {
                await onSignOut();
                await onAdminSignIn();
              }}
              className="px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655]"
            >
              Switch to Administrator Account
            </button>
          </div>
        </div>
      </section>
    );
  }

  const activeZone = zones.find((z) => z.id === selectedZoneId) || zones[0];
  const allApprovedCitizens = citizens.filter((c) => c.verificationStatus === 'approved');
  const approvedCitizensInZone = allApprovedCitizens.filter(
    (c) =>
      (!activeZone || c.zoneId === activeZone.id || c.district === activeZone.district) &&
      (targetOccupations.length === 0 || targetOccupations.includes(c.occupation)),
  );
  const smsTargetCitizens = showAllApprovedResidents
    ? allApprovedCitizens
    : approvedCitizensInZone;
  const receiptByRecipientId = new Map(smsReceipts.map((r) => [r.recipientId, r]));

  const volunteerApplicants = portalProfiles.filter((p) => p.wantsToVolunteer);
  const pendingVolunteerCount = volunteerApplicants.filter(
    (p) => p.volunteerStatus === 'pending',
  ).length;
  const newReportsCount = situationReports.filter((r) => r.status === 'new').length;
  const pendingRiverCount = riverConditions.filter((p) => p.status === 'pending').length;
  const visibleRiverConditions =
    rcFilter === 'all'
      ? riverConditions
      : riverConditions.filter((p) => p.status === rcFilter);
  const pendingSuggestionsCount = suggestions.filter((s) => s.status === 'pending').length;
  const visibleSuggestions =
    suggestionFilter === 'all'
      ? suggestions
      : suggestions.filter((s) => s.status === suggestionFilter);

  const handleSeedBaseline = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      await seedBaselineDatabase();
      await onSiteConfigUpdated();
      setFeedback({
        type: 'ok',
        text: 'CEGIS 2026 baseline zones, site configuration, milestones, and community events published to Firestore.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to initialize baseline database.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleGenerateAiAlert = async (zoneOverride?: ErosionZone) => {
    const targetZone = zoneOverride || activeZone;
    if (!targetZone) return;
    setAiDrafting(true);
    setDraftedAlert(null);
    setFeedback(null);
    setSmsReceipts([]);
    try {
      const res = await generateEarlyWarningAlert({
        zone: targetZone,
        targetOccupations,
      });
      setDraftedAlert(res);
      setFeedback({
        type: 'ok',
        text: `Drafted Bangla SMS & IVR alert for ${targetZone.name} (Hybrid ${res.hybridRiskScore}/100, ${res.severity.toUpperCase()}). Review or edit the message below before sending.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to generate AI warning.',
      });
    } finally {
      setAiDrafting(false);
    }
  };

  const handleDispatchSms = async (singleCitizen?: CitizenRegistration) => {
    if (!activeZone || !draftedAlert) {
      setFeedback({
        type: 'err',
        text: 'Click "Analyze Risk & Draft Bangla SMS" first to prepare the Bangla message before sending.',
      });
      return;
    }
    const targetList = singleCitizen ? [singleCitizen] : smsTargetCitizens;
    if (targetList.length === 0) {
      setFeedback({
        type: 'err',
        text: 'No admin-approved residents with verified NID and phone numbers match this selection yet. Approve residents in the NID Verification tab first.',
      });
      return;
    }

    if (singleCitizen) {
      setSendingRecipientId(singleCitizen.id);
    } else {
      setSmsSending(true);
    }
    setFeedback(null);

    try {
      const summary = await dispatchSmsToRecipients({
        recipients: targetList.map((c) => ({
          id: c.id,
          fullName: c.fullName,
          phoneNumber: c.phoneNumber,
          occupation: c.occupation,
        })),
        banglaMessage: draftedAlert.banglaSms,
      });

      setSmsReceipts((prev) => {
        const merged = new Map(prev.map((r) => [r.recipientId, r]));
        for (const r of summary.receipts) {
          merged.set(r.recipientId, r);
        }
        return Array.from(merged.values());
      });

      await logDispatchedAlert({
        zoneId: activeZone.id,
        zoneName: activeZone.name,
        severity: draftedAlert.severity,
        banglaMessage: draftedAlert.banglaSms,
        englishSummary: draftedAlert.englishSummary,
        recipientCount: summary.deliveredCount,
        deliveryMode: summary.deliveryMode,
        aiModel: draftedAlert.modelUsed,
      });

      const modeLabel =
        summary.deliveryMode === 'custom_gateway' ? 'Custom SMS Gateway' : 'Gateway Preview';
      setFeedback({
        type: summary.failedCount > 0 && summary.deliveredCount === 0 ? 'err' : 'ok',
        text: singleCitizen
          ? summary.deliveredCount > 0
            ? `Sent Bangla SMS to ${singleCitizen.fullName} (${singleCitizen.phoneNumber}) via ${modeLabel}.`
            : `Failed to send SMS to ${singleCitizen.fullName}: ${summary.receipts[0]?.error || 'Gateway error'}.`
          : `Dispatched Bangla SMS to ${summary.deliveredCount}/${summary.totalTargeted} verified phone(s)${summary.failedCount > 0 ? ` (${summary.failedCount} failed)` : ''} via ${modeLabel}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to dispatch SMS.',
      });
    } finally {
      if (singleCitizen) {
        setSendingRecipientId(null);
      } else {
        setSmsSending(false);
      }
    }
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const hybrid = editingZone.safetyOverride
        ? Math.max(85, Math.round(editingZone.physicalScore * 0.65 + editingZone.mlRiskScore * 0.35))
        : Math.round(editingZone.physicalScore * 0.55 + editingZone.mlRiskScore * 0.45);
      await upsertErosionZone({ ...editingZone, hybridScore: hybrid });
      setFeedback({ type: 'ok', text: `Saved erosion zone "${editingZone.name}".` });
      setEditingZone({
        ...editingZone,
        id: '',
        name: '',
        upazila: '',
        conditionSummary: '',
        infrastructureNotes: '',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save erosion zone.',
      });
    }
  };

  const handleSaveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await saveSiteConfig(cmsForm);
      await onSiteConfigUpdated();
      setFeedback({ type: 'ok', text: 'Site CMS settings updated across the live portal.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update CMS config.',
      });
    }
  };

  const handleAddVerifiedCitizen = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!zonesInDatabase) {
      setFeedback({ type: 'err', text: 'Initialize Live Database first so the zone ID exists.' });
      return;
    }
    if (!BLUEPRINT_LIMITS.PHONE_REGEX.test(newCitizen.phoneNumber.trim())) {
      setFeedback({ type: 'err', text: 'Invalid phone number format.' });
      return;
    }
    if (!BLUEPRINT_LIMITS.NID_REGEX.test(newCitizen.nidNumber.trim())) {
      setFeedback({ type: 'err', text: 'NID must be 10–17 digits.' });
      return;
    }
    try {
      await submitCitizenRegistrationBatch(
        [
          {
            ...newCitizen,
            registeredByName: user.displayName || 'Admin Field Officer',
            relationshipNote: 'Direct Admin Entry',
          },
        ],
        'approved',
      );
      setFeedback({ type: 'ok', text: `${newCitizen.fullName} verified and added to database.` });
      setNewCitizen({ ...newCitizen, fullName: '', nidNumber: '', unionName: '' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to add citizen.',
      });
    }
  };

  const handleInspectVolunteers = async (eventId: string) => {
    setInspectedEventId(eventId);
    try {
      const list = await fetchEventVolunteersAdmin(eventId);
      setEventVolunteers(list);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load volunteers.',
      });
    }
  };

  const pendingCount = citizens.filter((c) => c.verificationStatus === 'pending').length;
  const approvedCount = citizens.filter((c) => c.verificationStatus === 'approved').length;
  const visibleCitizens =
    citizenFilter === 'all'
      ? citizens
      : citizens.filter((c) => c.verificationStatus === citizenFilter);

  return (
    <section className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-5 sm:space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 sm:pb-6 border-b border-stone-200">
        <div>
          <button
            type="button"
            onClick={onBackToPortal}
            className="text-xs font-medium text-[#0e5a6d] hover:underline inline-flex items-center gap-1 mb-2 py-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Public Portal
          </button>
          <p className="text-xs font-medium text-stone-500 break-all">
            Admin CMS &amp; Operations · Signed in as {user.email}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 mt-1">
            Nodi Rokkha Control Center
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
          {!zonesInDatabase && (
            <button
              type="button"
              onClick={handleSeedBaseline}
              disabled={seeding}
              className="px-4 py-2 min-h-[40px] text-xs font-medium text-white bg-[#c23b2b] rounded-lg hover:bg-[#a32f21] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? 'Publishing...' : 'Initialize Live Database (CEGIS 2026)'}
            </button>
          )}
          <div className="text-xs font-mono tabular-nums text-stone-600 bg-white border border-stone-200 rounded-lg px-3 py-2">
            Verified Phones: {approvedCount} · Pending NID: {pendingCount}
          </div>
        </div>
      </div>

      {/* Tab Bar (Horizontally scrollable on mobile) */}
      <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg overflow-x-auto no-scrollbar w-full lg:w-fit">
        {(
          [
            { id: 'alerts', label: 'AI Warning & SMS' },
            { id: 'model', label: 'Model & Earth Engine' },
            { id: 'citizens', label: `NID Verification (${pendingCount})` },
            { id: 'volunteers', label: `Volunteer Approvals (${pendingVolunteerCount})` },
            { id: 'riverConditions', label: `River Condition (${pendingRiverCount})` },
            { id: 'reports', label: `Field Reports (${newReportsCount})` },
            { id: 'suggestions', label: `Suggestions (${pendingSuggestionsCount})` },
            { id: 'zones', label: 'Erosion Zones' },
            { id: 'cms', label: 'Site CMS' },
            { id: 'operations', label: 'Donations & Events' },
          ] as Array<{ id: AdminTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-[#c23b2b]/8 border-[#c23b2b]/25 text-[#8f2418]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1B: Hybrid Erosion Model & Google Earth Engine */}
      {activeTab === 'model' && (
        <ModelEarthEngineTab
          zones={zones}
          zonesInDatabase={zonesInDatabase}
          onFeedback={setFeedback}
          onJumpToAlert={(zoneId, zoneName, zoneOverride) => {
            const matchedZone =
              zoneOverride || zones.find((z) => z.id === zoneId) || activeZone;
            setSelectedZoneId(zoneId);
            setActiveTab('alerts');
            if (matchedZone) {
              void handleGenerateAiAlert(matchedZone);
            } else {
              setFeedback({
                type: 'ok',
                text: `Selected ${zoneName} in AI Warning & SMS. Click "Analyze Risk & Draft Bangla SMS" to generate and review the Bangla SMS before dispatching.`,
              });
            }
          }}
        />
      )}

      {/* TAB 1: AI Early Warning & SMS Dispatch */}
      {activeTab === 'alerts' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-5">
              <div>
                <h2 className="font-display text-xl font-semibold text-stone-900">
                  Hybrid Model &amp; Gemini Alert Engine
                </h2>
                <p className="text-xs text-stone-500 mt-1">
                  Select a riverbank corridor and occupation filter to generate a targeted Bangla
                  SMS warning, review every recipient below, and send individually or to everyone.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Target Erosion Corridor
                </label>
                <select
                  value={selectedZoneId}
                  onChange={(e) => {
                    setSelectedZoneId(e.target.value);
                    setDraftedAlert(null);
                    setSmsReceipts([]);
                  }}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
                >
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.district} — {z.name} (Risk {z.hybridScore}/100)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-2">
                  Occupation Focus (leave empty for all approved households)
                </label>
                <div className="flex flex-wrap gap-2">
                  {OCCUPATION_FILTERS.map((occ) => {
                    const active = targetOccupations.includes(occ);
                    return (
                      <button
                        key={occ}
                        type="button"
                        onClick={() =>
                          setTargetOccupations((prev) =>
                            active ? prev.filter((o) => o !== occ) : [...prev, occ],
                          )
                        }
                        className={`px-3 py-1.5 min-h-[36px] text-xs rounded-lg border transition-colors ${
                          active
                            ? 'bg-[#0e5a6d] text-white border-[#0e5a6d]'
                            : 'bg-stone-50 text-stone-700 border-stone-200'
                        }`}
                      >
                        {occ}
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeZone && (
                <div className="p-4 rounded-lg bg-stone-50 border border-stone-200 text-xs space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">Physical / ML / Hybrid:</span>
                    <span className="font-mono tabular-nums font-semibold text-stone-900">
                      {activeZone.physicalScore} / {activeZone.mlRiskScore} / {activeZone.hybridScore}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">Safety Override:</span>
                    <span className="font-medium text-stone-900">
                      {activeZone.safetyOverride ? 'Active (High Priority)' : 'Standard'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">Approved Phones Matching Zone:</span>
                    <span className="font-mono tabular-nums font-semibold text-[#0e5a6d]">
                      {approvedCitizensInZone.length} verified resident(s)
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleGenerateAiAlert()}
                disabled={aiDrafting || !activeZone}
                className="w-full px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <Radio className="w-4 h-4" />
                {aiDrafting ? 'Generating Bangla SMS...' : 'Analyze Risk & Draft Bangla SMS'}
              </button>
            </div>

            <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-5">
              <h3 className="font-display text-xl font-semibold text-stone-900">
                SMS &amp; IVR Broadcast Preview
              </h3>

              {aiDrafting ? (
                <div className="py-12 px-4 text-center text-sm text-stone-600 border border-dashed border-[#0e5a6d]/30 bg-[#0e5a6d]/5 rounded-lg space-y-2">
                  <Radio className="w-5 h-5 text-[#0e5a6d] mx-auto animate-pulse" />
                  <div className="font-medium text-stone-900">
                    Drafting Bangla SMS &amp; IVR Alert{activeZone ? ` for ${activeZone.name}` : ''}...
                  </div>
                  <div className="text-xs text-stone-500">
                    You will be able to read, edit, and choose who receives the message below.
                  </div>
                </div>
              ) : !draftedAlert ? (
                <div className="py-12 px-4 text-center text-sm text-stone-500 border border-dashed border-stone-200 rounded-lg">
                  Select a corridor and click &ldquo;Analyze Risk &amp; Draft Bangla SMS&rdquo; to
                  generate the exact Bangla SMS, voice call script, and English summary ready for
                  individual or bulk sending.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-stone-50 border border-stone-200 text-xs">
                    <div>
                      <div className="text-stone-500">AI Hybrid Verdict</div>
                      <div className="font-mono tabular-nums font-semibold text-stone-900 text-base">
                        {draftedAlert.hybridRiskScore}/100
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-500">Severity</div>
                      <div className="font-semibold uppercase text-[#c23b2b] text-sm mt-0.5">
                        {draftedAlert.severity}
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-500">Recipients Selected</div>
                      <div className="font-mono tabular-nums font-semibold text-[#0e5a6d] text-base">
                        {smsTargetCitizens.length}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-stone-700">
                        Bangla SMS Message That Will Be Sent (Editable)
                      </label>
                      <span className="text-[11px] font-mono tabular-nums text-stone-500">
                        {draftedAlert.banglaSms.length}/580 chars
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      maxLength={580}
                      value={draftedAlert.banglaSms}
                      onChange={(e) =>
                        setDraftedAlert({ ...draftedAlert, banglaSms: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 text-sm font-bengali bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d] leading-relaxed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Bangla IVR Voice Call Script
                    </label>
                    <div className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-sm font-bengali text-stone-800 leading-relaxed">
                      {draftedAlert.ivrVoiceScriptBangla}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg bg-stone-50 border border-stone-200 text-xs text-stone-700 space-y-1.5">
                    <div>
                      <span className="font-semibold text-stone-900">What This Says (English Summary):</span>{' '}
                      {draftedAlert.englishSummary}
                    </div>
                    <div>
                      <span className="font-semibold text-stone-900">Recommended Action:</span>{' '}
                      {draftedAlert.recommendedAction}
                    </div>
                  </div>

                  {smsTargetCitizens.length === 0 && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      There are currently <strong>0 verified resident phone numbers</strong> matching
                      this selection. Approve citizen registrations in the{' '}
                      <strong>NID Verification</strong> tab or switch the roster below to{' '}
                      <strong>All Approved</strong>.
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleDispatchSms()}
                    disabled={smsSending || Boolean(sendingRecipientId) || smsTargetCitizens.length === 0}
                    className="w-full px-4 py-3 text-sm font-medium text-white bg-[#c23b2b] rounded-lg hover:bg-[#a32f21] disabled:opacity-50 inline-flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    {smsSending
                      ? `Sending SMS to ${smsTargetCitizens.length} Resident(s)...`
                      : `Send All — Broadcast Bangla SMS to ${smsTargetCitizens.length} Verified Phone(s)`}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Full Recipient Roster: View Numbers, Details, Individual Send & Send All */}
          <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-stone-200">
              <div>
                <h3 className="font-display text-lg font-semibold text-stone-900">
                  Verified Members &amp; Phone Numbers ({smsTargetCitizens.length})
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Inspect each member&rsquo;s verified phone number, location, occupation, and
                  household details. Send to one resident or click <strong>Send All</strong>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-1 bg-stone-100 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setShowAllApprovedResidents(false)}
                    className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                      !showAllApprovedResidents
                        ? 'bg-white text-stone-900 shadow-sm'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Matching Zone ({approvedCitizensInZone.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllApprovedResidents(true)}
                    className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                      showAllApprovedResidents
                        ? 'bg-white text-stone-900 shadow-sm'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    All Approved ({allApprovedCitizens.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleDispatchSms()}
                  disabled={
                    !draftedAlert ||
                    smsSending ||
                    Boolean(sendingRecipientId) ||
                    smsTargetCitizens.length === 0
                  }
                  className="px-4 py-2 min-h-[38px] text-xs font-medium text-white bg-[#c23b2b] rounded-lg hover:bg-[#a32f21] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  {smsSending ? 'Sending All...' : `Send All (${smsTargetCitizens.length})`}
                </button>
              </div>
            </div>

            {!draftedAlert && smsTargetCitizens.length > 0 && (
              <div className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs text-stone-600">
                Click <strong>&ldquo;Analyze Risk &amp; Draft Bangla SMS&rdquo;</strong> above to
                enable the individual and Send All buttons for these verified residents.
              </div>
            )}

            {smsTargetCitizens.length === 0 ? (
              <p className="text-sm text-stone-500 py-6 text-center">
                No verified residents found for this filter. Approve citizens in the{' '}
                <strong>NID Verification</strong> tab first.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 bg-stone-50">
                      <th className="py-2.5 px-3 font-medium">Member Name &amp; Helper</th>
                      <th className="py-2.5 px-3 font-medium">Phone Number &amp; NID</th>
                      <th className="py-2.5 px-3 font-medium">Occupation &amp; Family</th>
                      <th className="py-2.5 px-3 font-medium">Location &amp; Match</th>
                      <th className="py-2.5 px-3 font-medium">Delivery Status</th>
                      <th className="py-2.5 px-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {smsTargetCitizens.map((c) => {
                      const receipt = receiptByRecipientId.get(c.id);
                      const isRowSending = sendingRecipientId === c.id;
                      const matchLabel =
                        activeZone && c.zoneId === activeZone.id
                          ? 'Exact Zone'
                          : activeZone && c.district === activeZone.district
                            ? 'District Match'
                            : 'Other Zone';
                      return (
                        <tr key={c.id} className="hover:bg-stone-50/70">
                          <td className="py-3 px-3">
                            <div className="font-semibold text-stone-900">{c.fullName}</div>
                            <div className="text-[11px] text-stone-400">
                              By {c.registeredByName || 'Portal User'} ({c.relationshipNote || 'Self'})
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums">
                            <div className="text-stone-900 font-medium">{c.phoneNumber}</div>
                            <div className="text-[11px] text-stone-500">NID: {c.nidNumber}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="text-stone-900">{c.occupation}</div>
                            <div className="text-[11px] text-stone-500">
                              Household: {c.householdSize}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="text-stone-900">
                              {c.district} — {c.unionName}
                            </div>
                            <span
                              className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                matchLabel === 'Exact Zone'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : matchLabel === 'District Match'
                                    ? 'bg-sky-50 text-sky-800 border-sky-200'
                                    : 'bg-stone-100 text-stone-600 border-stone-200'
                              }`}
                            >
                              {matchLabel}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            {receipt ? (
                              <div className="space-y-0.5">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                                    receipt.status === 'failed'
                                      ? 'bg-[#c23b2b]/10 text-[#8f2418]'
                                      : 'bg-emerald-50 text-emerald-800'
                                  }`}
                                >
                                  {receipt.status}
                                </span>
                                {receipt.providerSid && (
                                  <div className="text-[10px] font-mono text-stone-500">
                                    {receipt.providerSid}
                                  </div>
                                )}
                                {receipt.error && (
                                  <div className="text-[10px] text-[#8f2418] max-w-[180px]">
                                    {receipt.error}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-stone-400">Ready</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => void handleDispatchSms(c)}
                              disabled={
                                !draftedAlert || smsSending || Boolean(sendingRecipientId)
                              }
                              className="px-3 py-1.5 min-h-[34px] text-xs font-medium text-white bg-[#0e5a6d] rounded-md hover:bg-[#0a4655] disabled:opacity-45 inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Send className="w-3 h-3" />
                              {isRowSending ? 'Sending...' : 'Send SMS'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Automatic Model SMS History (Shows exactly who the model sent SMS to & what message) */}
          <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-200">
              <div>
                <h3 className="font-display text-lg font-semibold text-stone-900">
                  Recent Automatic Model SMS Dispatches
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  When the erosion model flags a critical site, every member who received the
                  automatic Bangla SMS and their phone number appear here (repeats every{' '}
                  {autoSmsStatus?.repeatHours ?? 48}h while critical).
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadAutoSmsHistory()}
                disabled={loadingAutoSms}
                className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-stone-700 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200 inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAutoSms ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {!autoSmsStatus || autoSmsStatus.trackedCriticalZones.length === 0 ? (
              <p className="text-xs text-stone-500 py-3">
                No automatic critical-site SMS dispatches recorded yet.
              </p>
            ) : (
              <div className="space-y-4">
                {autoSmsStatus.trackedCriticalZones.map((item) => (
                  <div
                    key={item.zoneId}
                    className="border border-stone-200 rounded-lg p-4 space-y-3 bg-stone-50/50"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                      <div>
                        <div className="font-semibold text-stone-900">
                          {item.zoneName} ({item.district}) · Hybrid {item.hybridScore}/100 · Alert #
                          {item.repeatNumber}
                        </div>
                        <div className="text-[11px] font-mono text-stone-500 mt-0.5">
                          Delivered {item.deliveredCount}/{item.recipientCount} · Sent:{' '}
                          {new Date(item.lastSentAt).toLocaleString()}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-stone-600">
                        {item.cooldownActive
                          ? `Next repeat after ${new Date(item.nextRepeatEligibleAt).toLocaleString()}`
                          : 'Eligible to repeat on next check'}
                      </span>
                    </div>

                    <div className="p-3 rounded-md bg-white border border-stone-200 text-xs font-bengali text-stone-800 leading-relaxed">
                      {item.lastSmsPreview}
                    </div>

                    {item.recipients && item.recipients.length > 0 ? (
                      <div className="overflow-x-auto bg-white border border-stone-200 rounded-md">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-stone-200 text-stone-500 bg-stone-50">
                              <th className="py-2 px-3 font-medium">Member</th>
                              <th className="py-2 px-3 font-medium">Phone Number</th>
                              <th className="py-2 px-3 font-medium">Occupation</th>
                              <th className="py-2 px-3 font-medium text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-100">
                            {item.recipients.map((rec) => (
                              <tr key={`${item.zoneId}-${rec.recipientId}`}>
                                <td className="py-2 px-3 font-medium text-stone-900">
                                  {rec.fullName}
                                </td>
                                <td className="py-2 px-3 font-mono text-stone-800">
                                  {rec.phoneNumber}
                                </td>
                                <td className="py-2 px-3 text-stone-600">{rec.occupation}</td>
                                <td className="py-2 px-3 text-right">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded font-mono text-[10px] font-semibold ${
                                      rec.status === 'failed'
                                        ? 'bg-[#c23b2b]/10 text-[#8f2418]'
                                        : 'bg-emerald-50 text-emerald-800'
                                    }`}
                                  >
                                    {rec.status}
                                  </span>
                                  {rec.error && (
                                    <div className="text-[10px] text-[#8f2418] mt-0.5">
                                      {rec.error}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="text-[11px] text-stone-500">
                        Recipient breakdown was not recorded for this earlier dispatch.
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Citizen NID Verification & People Database */}
      {activeTab === 'citizens' && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-stone-200 mb-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-stone-900">
                  Citizen NID &amp; Phone Verification Queue
                </h2>
                <p className="text-xs text-stone-500">
                  Approving a resident activates their phone for Bangla SMS alerts and sends a
                  portal notification to the volunteer/helper who registered them.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto no-scrollbar w-full md:w-fit">
                {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCitizenFilter(st)}
                    className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 ${
                      citizenFilter === st ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {visibleCitizens.length === 0 ? (
              <p className="text-sm text-stone-500 py-6 text-center">
                No citizen registrations match this filter yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 bg-stone-50">
                      <th className="py-2.5 px-3 font-medium">Resident &amp; Registered By</th>
                      <th className="py-2.5 px-3 font-medium">Phone &amp; NID</th>
                      <th className="py-2.5 px-3 font-medium">Location</th>
                      <th className="py-2.5 px-3 font-medium">Status &amp; Reviewer Note</th>
                      <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {visibleCitizens.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-stone-900">{c.fullName}</div>
                          <div className="text-stone-500">
                            {c.occupation} · Household {c.householdSize}
                          </div>
                          <div className="text-[11px] text-stone-400">
                            By {c.registeredByName || 'Portal User'} ({c.relationshipNote || 'Self'})
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums">
                          <div className="text-stone-900">{c.phoneNumber}</div>
                          <div className="text-stone-500">NID: {c.nidNumber}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-stone-900">{c.district}</div>
                          <div className="text-stone-500">{c.unionName}</div>
                        </td>
                        <td className="py-3 px-3 space-y-1.5">
                          <div
                            className={`font-semibold capitalize ${
                              c.verificationStatus === 'approved'
                                ? 'text-emerald-700'
                                : c.verificationStatus === 'rejected'
                                  ? 'text-[#c23b2b]'
                                  : 'text-amber-700'
                            }`}
                          >
                            {c.verificationStatus}
                          </div>
                          <input
                            type="text"
                            placeholder="Optional NID review note"
                            value={reviewNotes[c.id] ?? c.adminNotes ?? ''}
                            onChange={(e) =>
                              setReviewNotes({ ...reviewNotes, [c.id]: e.target.value })
                            }
                            className="w-44 px-2 py-1 text-[11px] bg-stone-50 border border-stone-200 rounded"
                          />
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              title="Approve NID & Notify Helper"
                              onClick={() =>
                                updateCitizenVerification(
                                  c,
                                  'approved',
                                  reviewNotes[c.id] ?? c.adminNotes ?? 'NID verified by admin',
                                )
                              }
                              className="p-1.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Reject"
                              onClick={() =>
                                updateCitizenVerification(
                                  c,
                                  'rejected',
                                  reviewNotes[c.id] ?? c.adminNotes ?? 'NID verification failed',
                                )
                              }
                              className="p-1.5 rounded bg-amber-50 text-amber-700 hover:bg-amber-100"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete Record"
                              onClick={() => deleteCitizenRegistration(c.id)}
                              className="p-1.5 rounded bg-stone-100 text-stone-600 hover:text-[#c23b2b]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <form
            onSubmit={handleAddVerifiedCitizen}
            className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-stone-900">
              Add Verified Resident Directly (Field Officer Entry)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newCitizen.fullName}
                onChange={(e) => setNewCitizen({ ...newCitizen, fullName: e.target.value })}
                className="px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
              <input
                type="tel"
                required
                placeholder="+8801712345678"
                value={newCitizen.phoneNumber}
                onChange={(e) => setNewCitizen({ ...newCitizen, phoneNumber: e.target.value })}
                className="px-3 py-2.5 text-base sm:text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="NID (10-17 digits)"
                value={newCitizen.nidNumber}
                onChange={(e) =>
                  setNewCitizen({
                    ...newCitizen,
                    nidNumber: e.target.value.replace(/[^0-9]/g, ''),
                  })
                }
                className="px-3 py-2.5 text-base sm:text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Occupation (e.g. Farmer)"
                value={newCitizen.occupation}
                onChange={(e) => setNewCitizen({ ...newCitizen, occupation: e.target.value })}
                className="px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
              <select
                value={newCitizen.zoneId}
                onChange={(e) => {
                  const found = zones.find((z) => z.id === e.target.value);
                  setNewCitizen({
                    ...newCitizen,
                    zoneId: e.target.value,
                    district: found ? found.district : newCitizen.district,
                  });
                }}
                className="px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg md:col-span-2"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.district} — {z.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Union / Village"
                value={newCitizen.unionName}
                onChange={(e) => setNewCitizen({ ...newCitizen, unionName: e.target.value })}
                className="px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2.5 min-h-[44px] text-xs font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Approved Resident
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: Regional Volunteer Account Approvals */}
      {activeTab === 'volunteers' && (
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-stone-900">
              Regional Volunteer Applications ({volunteerApplicants.length})
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Review portal users who requested to join as volunteers in their respective division
              and district. Approving automatically sends an in-portal notification.
            </p>
          </div>

          {volunteerApplicants.length === 0 ? (
            <p className="text-sm text-stone-500 py-6 text-center">
              No regional volunteer applications submitted yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500 bg-stone-50">
                    <th className="py-2.5 px-3 font-medium">Applicant</th>
                    <th className="py-2.5 px-3 font-medium">Division &amp; District</th>
                    <th className="py-2.5 px-3 font-medium">Role &amp; NID</th>
                    <th className="py-2.5 px-3 font-medium">Status &amp; Note</th>
                    <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {volunteerApplicants.map((p) => (
                    <tr key={p.uid}>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-stone-900">{p.fullName}</div>
                        <div className="font-mono text-stone-500">
                          {p.phoneNumber} · {p.email}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-stone-900">{p.district}</div>
                        <div className="text-stone-500">{p.division}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-stone-900">{p.volunteerRole}</div>
                        <div className="font-mono text-stone-500">
                          {p.nidNumber ? `NID: ${p.nidNumber}` : 'No NID supplied'}
                        </div>
                      </td>
                      <td className="py-3 px-3 space-y-1.5">
                        <div
                          className={`font-semibold capitalize ${
                            p.volunteerStatus === 'approved'
                              ? 'text-emerald-700'
                              : p.volunteerStatus === 'rejected'
                                ? 'text-[#c23b2b]'
                                : 'text-amber-700'
                          }`}
                        >
                          {p.volunteerStatus}
                        </div>
                        <input
                          type="text"
                          placeholder="Approval note"
                          value={volunteerNotes[p.uid] ?? p.adminNotes ?? ''}
                          onChange={(e) =>
                            setVolunteerNotes({ ...volunteerNotes, [p.uid]: e.target.value })
                          }
                          className="w-40 px-2 py-1 text-[11px] bg-stone-50 border border-stone-200 rounded"
                        />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Approve Volunteer & Send Portal Notification"
                            onClick={async () => {
                              await reviewVolunteerProfileAdmin(
                                p,
                                'approved',
                                volunteerNotes[p.uid] ?? 'Approved for regional mobilization',
                              );
                              setFeedback({
                                type: 'ok',
                                text: `Approved ${p.fullName} and sent portal notification.`,
                              });
                            }}
                            className="p-1.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Decline"
                            onClick={async () => {
                              await reviewVolunteerProfileAdmin(
                                p,
                                'rejected',
                                volunteerNotes[p.uid] ?? 'Incomplete details',
                              );
                              setFeedback({
                                type: 'ok',
                                text: `Updated application status for ${p.fullName}.`,
                              });
                            }}
                            className="p-1.5 rounded bg-amber-50 text-amber-700 hover:bg-amber-100"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3B: Public Contact & River Situation Reports */}
      {activeTab === 'reports' && (
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-stone-900">
              Public River Situation &amp; Contact Reports ({situationReports.length})
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Reports and riverbank photos submitted directly by citizens without login.
            </p>
          </div>

          {situationReports.length === 0 ? (
            <p className="text-sm text-stone-500 py-8 text-center">
              No public situation reports submitted yet.
            </p>
          ) : (
            <div className="space-y-4">
              {situationReports.map((rep) => (
                <div
                  key={rep.id}
                  className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3 text-xs"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-stone-900">
                          {rep.reporterName}
                        </span>
                        <span className="font-mono text-stone-600">{rep.phoneOrContact}</span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold uppercase text-[10px] ${
                            rep.urgency === 'emergency'
                              ? 'bg-[#c23b2b]/15 text-[#c23b2b]'
                              : rep.urgency === 'urgent'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-stone-200 text-stone-700'
                          }`}
                        >
                          {rep.urgency}
                        </span>
                      </div>
                      <div className="text-stone-500">
                        {rep.district} · {rep.upazilaOrUnion} · {rep.riverName} River ·{' '}
                        <span className="font-medium text-stone-700">{rep.situationType}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                      <input
                        type="text"
                        placeholder="Coordinator note"
                        value={reportNotes[rep.id] ?? rep.adminNotes ?? ''}
                        onChange={(e) =>
                          setReportNotes({ ...reportNotes, [rep.id]: e.target.value })
                        }
                        className="px-2.5 py-2 text-base sm:text-xs bg-white border border-stone-200 rounded w-full sm:w-44"
                      />
                      <select
                        value={rep.status}
                        onChange={(e) =>
                          updateSituationReportStatusAdmin(
                            rep.id,
                            e.target.value as SituationReportStatus,
                            reportNotes[rep.id] ?? rep.adminNotes ?? '',
                          )
                        }
                        className="px-2.5 py-2 text-base sm:text-xs bg-white border border-stone-200 rounded flex-1 sm:flex-initial"
                      >
                        <option value="new">New</option>
                        <option value="reviewing">Reviewing</option>
                        <option value="dispatched">Team Dispatched</option>
                        <option value="resolved">Resolved</option>
                      </select>
                      <button
                        type="button"
                        title="Delete report"
                        onClick={() => deleteSituationReportAdmin(rep.id)}
                        className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded bg-white border border-stone-200 text-stone-500 hover:text-[#c23b2b]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-stone-800 leading-relaxed whitespace-pre-wrap">
                    {rep.description}
                  </p>

                  {rep.imageUrls &&
                    rep.imageUrls.filter((u) =>
                      /^\/api\/contact\/images\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(u),
                    ).length > 0 && (
                      <div className="flex flex-wrap gap-3 pt-1">
                        {rep.imageUrls
                          .filter((u) =>
                            /^\/api\/contact\/images\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(u),
                          )
                          .map((url, idx) => (
                        <button
                          key={`${rep.id}-img-${idx}`}
                          type="button"
                          onClick={() => setLightboxImageUrl(url)}
                          className="rounded-lg overflow-hidden border border-stone-200 bg-white hover:opacity-90"
                        >
                          <img
                            src={url}
                            alt={`Situation report attachment ${idx + 1}`}
                            className="w-28 h-20 object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3C: River Condition Daily Community Posts Moderation */}
      {activeTab === 'riverConditions' && (
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-stone-200">
            <div>
              <h2 className="font-display text-xl font-semibold text-stone-900">
                River Condition Moderation Queue ({riverConditions.length})
              </h2>
              <p className="text-xs text-stone-500 mt-1">
                Review daily posts and images submitted by registered users. Only approved posts
                appear publicly on the River Condition section. Approving or rejecting sends an
                in-portal notification to the author.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto no-scrollbar w-full md:w-fit shrink-0">
              {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setRcFilter(st)}
                  className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 ${
                    rcFilter === st ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {visibleRiverConditions.length === 0 ? (
            <p className="text-sm text-stone-500 py-8 text-center">
              No River Condition submissions match this filter yet.
            </p>
          ) : (
            <div className="space-y-4">
              {visibleRiverConditions.map((post) => (
                <div
                  key={post.id}
                  className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3 text-xs"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-stone-900">{post.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold capitalize text-[10px] ${
                            post.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : post.status === 'rejected'
                                ? 'bg-[#c23b2b]/15 text-[#c23b2b]'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {post.status}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-stone-200 text-stone-700 font-medium text-[10px]">
                          {post.conditionStatus}
                        </span>
                      </div>
                      <div className="text-stone-500">
                        By <span className="font-medium text-stone-700">{post.authorName}</span> ·{' '}
                        {post.riverName} · {post.district}
                        {post.locationNote ? ` (${post.locationNote})` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
                      <input
                        type="text"
                        placeholder="Optional review note"
                        value={rcNotes[post.id] ?? post.adminNotes ?? ''}
                        onChange={(e) =>
                          setRcNotes({ ...rcNotes, [post.id]: e.target.value })
                        }
                        className="px-2.5 py-2 text-base sm:text-xs bg-white border border-stone-200 rounded w-full sm:w-44"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await reviewRiverConditionAdmin(
                            post,
                            'approved',
                            rcNotes[post.id] ?? post.adminNotes ?? 'Verified by administrator',
                          );
                          setFeedback({
                            type: 'ok',
                            text: `Approved and published "${post.title}" to the public River Condition section.`,
                          });
                        }}
                        className="px-3 py-2 min-h-[38px] rounded bg-emerald-600 text-white font-medium hover:bg-emerald-700 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve &amp; Publish
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await reviewRiverConditionAdmin(
                            post,
                            'rejected',
                            rcNotes[post.id] ?? post.adminNotes ?? 'Did not meet verification guidelines',
                          );
                          setFeedback({
                            type: 'ok',
                            text: `Rejected "${post.title}" and notified the author.`,
                          });
                        }}
                        className="px-3 py-2 min-h-[38px] rounded bg-amber-100 text-amber-900 font-medium hover:bg-amber-200 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                      <button
                        type="button"
                        title="Delete post"
                        onClick={async () => {
                          await deleteRiverConditionPost(post.id);
                          setFeedback({ type: 'ok', text: `Deleted post "${post.title}".` });
                        }}
                        className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded bg-white border border-stone-200 text-stone-500 hover:text-[#c23b2b]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-stone-800 leading-relaxed whitespace-pre-wrap">
                    {post.content}
                  </p>

                  {post.imageUrls &&
                    post.imageUrls.filter((u) =>
                      /^\/api\/river-conditions\/images\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(u),
                    ).length > 0 && (
                      <div className="flex flex-wrap gap-3 pt-1">
                        {post.imageUrls
                          .filter((u) =>
                            /^\/api\/river-conditions\/images\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(
                              u,
                            ),
                          )
                          .map((url, idx) => (
                        <button
                          key={`${post.id}-rc-img-${idx}`}
                          type="button"
                          onClick={() => setLightboxImageUrl(url)}
                          className="rounded-lg overflow-hidden border border-stone-200 bg-white hover:opacity-90"
                        >
                          <img
                            src={url}
                            alt={`River condition upload ${idx + 1}`}
                            className="w-28 h-20 object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: Community Prevention Suggestions (Admin-Only Review Queue) */}
      {activeTab === 'suggestions' && (
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-stone-200">
            <div>
              <h2 className="font-display text-xl font-semibold text-stone-900">
                Community Prevention Suggestions ({suggestions.length})
              </h2>
              <p className="text-xs text-stone-500 mt-1">
                Ideas submitted on the Prevention &amp; Solutions page are private and visible only
                to administrators until reviewed.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto no-scrollbar w-full md:w-fit">
              {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSuggestionFilter(st)}
                  className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 ${
                    suggestionFilter === st ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {visibleSuggestions.length === 0 ? (
            <p className="text-sm text-stone-500 py-8 text-center">
              No community suggestions match this filter yet.
            </p>
          ) : (
            <div className="space-y-4">
              {visibleSuggestions.map((item) => {
                let submittedLabel = 'Just now';
                if (item.createdAt) {
                  if (
                    typeof item.createdAt === 'object' &&
                    item.createdAt !== null &&
                    'toDate' in item.createdAt &&
                    typeof (item.createdAt as { toDate: () => Date }).toDate === 'function'
                  ) {
                    submittedLabel = (item.createdAt as { toDate: () => Date })
                      .toDate()
                      .toLocaleString();
                  } else if (
                    typeof item.createdAt === 'object' &&
                    item.createdAt !== null &&
                    'seconds' in item.createdAt
                  ) {
                    submittedLabel = new Date(
                      Number((item.createdAt as { seconds: number }).seconds) * 1000,
                    ).toLocaleString();
                  }
                }

                return (
                  <article
                    key={item.id}
                    className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-stone-900">
                            {item.name || 'Anonymous'}
                          </span>
                          {item.location && (
                            <span className="text-stone-500">· {item.location}</span>
                          )}
                          <span
                            className={`font-semibold uppercase text-[10px] tracking-wide ${
                              item.status === 'approved'
                                ? 'text-emerald-700'
                                : item.status === 'rejected'
                                  ? 'text-[#c23b2b]'
                                  : 'text-amber-700'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-stone-400">
                          {submittedLabel}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <input
                          type="text"
                          maxLength={300}
                          placeholder="Optional reviewer note"
                          value={suggestionNotes[item.id] ?? item.adminNotes ?? ''}
                          onChange={(e) =>
                            setSuggestionNotes({ ...suggestionNotes, [item.id]: e.target.value })
                          }
                          className="w-44 px-2.5 py-1.5 text-[11px] bg-white border border-stone-200 rounded-md"
                        />
                        <button
                          type="button"
                          title="Approve Suggestion"
                          onClick={async () => {
                            try {
                              await reviewCommunitySuggestionAdmin(
                                item.id,
                                'approved',
                                suggestionNotes[item.id] ?? item.adminNotes ?? '',
                              );
                              setFeedback({
                                type: 'ok',
                                text: 'Suggestion marked as approved.',
                              });
                            } catch (err) {
                              setFeedback({
                                type: 'err',
                                text:
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to approve suggestion.',
                              });
                            }
                          }}
                          className="px-2.5 py-1.5 min-h-[34px] text-xs font-medium rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          title="Reject Suggestion"
                          onClick={async () => {
                            try {
                              await reviewCommunitySuggestionAdmin(
                                item.id,
                                'rejected',
                                suggestionNotes[item.id] ?? item.adminNotes ?? '',
                              );
                              setFeedback({
                                type: 'ok',
                                text: 'Suggestion marked as rejected.',
                              });
                            } catch (err) {
                              setFeedback({
                                type: 'err',
                                text:
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to reject suggestion.',
                              });
                            }
                          }}
                          className="px-2.5 py-1.5 min-h-[34px] text-xs font-medium rounded-md bg-amber-50 text-amber-800 hover:bg-amber-100 inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject
                        </button>
                        <button
                          type="button"
                          title="Delete Suggestion"
                          onClick={async () => {
                            try {
                              await deleteCommunitySuggestionAdmin(item.id);
                              setFeedback({
                                type: 'ok',
                                text: 'Suggestion deleted.',
                              });
                            } catch (err) {
                              setFeedback({
                                type: 'err',
                                text:
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to delete suggestion.',
                              });
                            }
                          }}
                          className="p-2 min-h-[34px] min-w-[34px] rounded-md bg-white border border-stone-200 text-stone-600 hover:text-[#c23b2b] inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-stone-800 whitespace-pre-wrap break-words leading-relaxed bg-white border border-stone-200 rounded-lg p-3.5">
                      {item.idea}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Erosion Zones CRUD */}
      {activeTab === 'zones' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveZone}
            className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-3.5"
          >
            <h2 className="font-display text-xl font-semibold text-stone-900">
              {editingZone.id ? 'Edit Erosion Zone' : 'Add New Erosion Corridor'}
            </h2>
            <input
              type="text"
              required
              placeholder="Zone Name (e.g. Fulchhari Jamuna Reach)"
              value={editingZone.name}
              onChange={(e) => setEditingZone({ ...editingZone, name: e.target.value })}
              className="w-full px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder="District"
                value={editingZone.district}
                onChange={(e) => setEditingZone({ ...editingZone, district: e.target.value })}
                className="px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Upazila"
                value={editingZone.upazila}
                onChange={(e) => setEditingZone({ ...editingZone, upazila: e.target.value })}
                className="px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="River"
                value={editingZone.riverName}
                onChange={(e) => setEditingZone({ ...editingZone, riverName: e.target.value })}
                className="px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="Timeframe (e.g. Monsoon 2026)"
                value={editingZone.timeframe}
                onChange={(e) => setEditingZone({ ...editingZone, timeframe: e.target.value })}
                className="px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
              <select
                value={editingZone.severity}
                onChange={(e) =>
                  setEditingZone({ ...editingZone, severity: e.target.value as SeverityLevel })
                }
                className="px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="moderate">Moderate</option>
                <option value="monitored">Monitored</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">
                  Physical Score (0-100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editingZone.physicalScore}
                  onChange={(e) =>
                    setEditingZone({ ...editingZone, physicalScore: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2.5 text-base sm:text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">
                  ML Risk Score (0-100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editingZone.mlRiskScore}
                  onChange={(e) =>
                    setEditingZone({ ...editingZone, mlRiskScore: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2.5 text-base sm:text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">Hectares</label>
                <input
                  type="number"
                  value={editingZone.hectaresAtRisk}
                  onChange={(e) =>
                    setEditingZone({ ...editingZone, hectaresAtRisk: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-2.5 text-base sm:text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">Families</label>
                <input
                  type="number"
                  value={editingZone.affectedFamilies}
                  onChange={(e) =>
                    setEditingZone({ ...editingZone, affectedFamilies: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-2.5 text-base sm:text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">Lat (20-27)</label>
                <input
                  type="number"
                  step="0.0001"
                  value={editingZone.latitude}
                  onChange={(e) =>
                    setEditingZone({ ...editingZone, latitude: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-2.5 text-base sm:text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">Lng (88-93)</label>
                <input
                  type="number"
                  step="0.0001"
                  value={editingZone.longitude}
                  onChange={(e) =>
                    setEditingZone({ ...editingZone, longitude: Number(e.target.value) })
                  }
                  className="w-full px-2.5 py-2.5 text-base sm:text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-stone-700 pt-1">
              <input
                type="checkbox"
                checked={editingZone.safetyOverride}
                onChange={(e) =>
                  setEditingZone({ ...editingZone, safetyOverride: e.target.checked })
                }
                className="w-4 h-4 shrink-0"
              />
              Enable Severe Physical Erosion Safety Override
            </label>
            <textarea
              rows={3}
              required
              placeholder="Condition summary & ground observations..."
              value={editingZone.conditionSummary}
              onChange={(e) =>
                setEditingZone({ ...editingZone, conditionSummary: e.target.value })
              }
              className="w-full px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
            />
            <input
              type="text"
              placeholder="Infrastructure notes (schools, mosques, clinics)"
              value={editingZone.infrastructureNotes}
              onChange={(e) =>
                setEditingZone({ ...editingZone, infrastructureNotes: e.target.value })
              }
              className="w-full px-3 py-2.5 text-base sm:text-xs bg-stone-50 border border-stone-200 rounded-lg"
            />
            <button
              type="submit"
              className="w-full px-4 py-2.5 min-h-[44px] text-xs font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] inline-flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Save Erosion Zone to Database
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-3">
            <h3 className="font-display text-lg font-semibold text-stone-900">
              Active Observatory Zones ({zones.length})
            </h3>
            <div className="divide-y divide-stone-100">
              {zones.map((z) => (
                <div key={z.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-stone-900">{z.name}</div>
                    <div className="text-stone-500">
                      {z.district} · {z.riverName} · {z.timeframe} · Hybrid {z.hybridScore}/100
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const { updatedAt: _omit, ...rest } = z;
                        setEditingZone(rest);
                      }}
                      className="px-2.5 py-1 rounded bg-stone-100 text-stone-700 hover:bg-stone-200"
                    >
                      Edit
                    </button>
                    {zonesInDatabase && (
                      <button
                        type="button"
                        onClick={() => deleteErosionZone(z.id)}
                        className="p-1.5 rounded bg-stone-100 text-stone-600 hover:text-[#c23b2b]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Site CMS Editor */}
      {activeTab === 'cms' && (
        <form
          onSubmit={handleSaveCms}
          className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4 max-w-3xl"
        >
          <div>
            <h2 className="font-display text-xl font-semibold text-stone-900">
              Live Site Content Management (No Code Required)
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Changes published here immediately update the public portal headlines, emergency
              hotlines, alert banner, and fundraising goals.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Portal Name</label>
              <input
                type="text"
                required
                value={cmsForm.siteName}
                onChange={(e) => setCmsForm({ ...cmsForm, siteName: e.target.value })}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Emergency Hotline
              </label>
              <input
                type="text"
                required
                value={cmsForm.emergencyHotline}
                onChange={(e) => setCmsForm({ ...cmsForm, emergencyHotline: e.target.value })}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">Hero Headline</label>
            <input
              type="text"
              required
              value={cmsForm.heroHeadline}
              onChange={(e) => setCmsForm({ ...cmsForm, heroHeadline: e.target.value })}
              className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Hero Subheadline
            </label>
            <textarea
              rows={2}
              required
              value={cmsForm.heroSubheadline}
              onChange={(e) => setCmsForm({ ...cmsForm, heroSubheadline: e.target.value })}
              className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Mission &amp; Abstract Statement
            </label>
            <textarea
              rows={3}
              required
              value={cmsForm.missionStatement}
              onChange={(e) => setCmsForm({ ...cmsForm, missionStatement: e.target.value })}
              className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Donation Goal (BDT)
              </label>
              <input
                type="number"
                min={1000}
                value={cmsForm.donationGoalBdt}
                onChange={(e) =>
                  setCmsForm({ ...cmsForm, donationGoalBdt: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Alert Banner Text
              </label>
              <input
                type="text"
                value={cmsForm.alertBannerText}
                onChange={(e) => setCmsForm({ ...cmsForm, alertBannerText: e.target.value })}
                className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-stone-700">
            <input
              type="checkbox"
              checked={cmsForm.alertBannerActive}
              onChange={(e) => setCmsForm({ ...cmsForm, alertBannerActive: e.target.checked })}
              className="w-4 h-4 shrink-0"
            />
            Display Priority Alert Strip at Top of Public Portal
          </label>

          <button
            type="submit"
            className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] inline-flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            Publish CMS Changes
          </button>
        </form>
      )}

      {/* TAB 6: Donations Allocation, Impact Milestones & Events */}
      {activeTab === 'operations' && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
            <h3 className="font-display text-xl font-semibold text-stone-900">
              Manage Donation Disbursements ({donations.length})
            </h3>
            {donations.length === 0 ? (
              <p className="text-xs text-stone-500">No donations recorded yet.</p>
            ) : (
              <div className="divide-y divide-stone-100">
                {donations.map((d) => (
                  <div
                    key={d.id}
                    className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-stone-900">
                        {d.donorDisplayName} · ৳{d.amountBdt.toLocaleString()} ({d.purposeCategory} ·{' '}
                        {d.targetDistrict})
                      </div>
                      <div className="font-mono text-stone-500">
                        {d.receiptRef} · {d.paymentMethod}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Field allocation note"
                        value={allocationNotes[d.id] ?? d.allocationNote ?? ''}
                        onChange={(e) =>
                          setAllocationNotes({ ...allocationNotes, [d.id]: e.target.value })
                        }
                        className="px-2.5 py-1.5 bg-stone-50 border border-stone-200 rounded w-48"
                      />
                      <select
                        value={d.status}
                        onChange={(e) =>
                          updateDonationAllocation(
                            d.id,
                            e.target.value as 'completed' | 'allocated' | 'delivered',
                            allocationNotes[d.id] ?? d.allocationNote ?? '',
                          )
                        }
                        className="px-2.5 py-1.5 bg-stone-50 border border-stone-200 rounded"
                      >
                        <option value="completed">Completed</option>
                        <option value="allocated">Allocated</option>
                        <option value="delivered">Delivered</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await createImpactMilestone(newMilestone);
                setNewMilestone({ ...newMilestone, title: '', summary: '' });
                setFeedback({ type: 'ok', text: 'Impact milestone published.' });
              }}
              className="bg-white border border-stone-200 rounded-xl p-6 space-y-3"
            >
              <h3 className="font-display text-lg font-semibold text-stone-900">
                Log Ground Relief Impact Milestone
              </h3>
              <input
                type="text"
                required
                placeholder="Milestone Title"
                value={newMilestone.title}
                onChange={(e) => setNewMilestone({ ...newMilestone, title: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="District"
                  value={newMilestone.district}
                  onChange={(e) => setNewMilestone({ ...newMilestone, district: e.target.value })}
                  className="px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Category"
                  value={newMilestone.category}
                  onChange={(e) => setNewMilestone({ ...newMilestone, category: e.target.value })}
                  className="px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  placeholder="Amount Disbursed (BDT)"
                  value={newMilestone.amountDisbursedBdt}
                  onChange={(e) =>
                    setNewMilestone({ ...newMilestone, amountDisbursedBdt: Number(e.target.value) })
                  }
                  className="px-3 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
                <input
                  type="number"
                  required
                  placeholder="Families Assisted"
                  value={newMilestone.familiesAssisted}
                  onChange={(e) =>
                    setNewMilestone({ ...newMilestone, familiesAssisted: Number(e.target.value) })
                  }
                  className="px-3 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <textarea
                rows={2}
                required
                placeholder="Summary of impact delivered..."
                value={newMilestone.summary}
                onChange={(e) => setNewMilestone({ ...newMilestone, summary: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655]"
              >
                Publish Impact Milestone
              </button>

              <div className="pt-3 border-t border-stone-100 space-y-2">
                {milestones.map((m) => (
                  <div key={m.id} className="flex items-center justify-between text-xs">
                    <span className="truncate pr-2 text-stone-700">{m.title}</span>
                    <button
                      type="button"
                      onClick={() => deleteImpactMilestone(m.id)}
                      className="text-stone-400 hover:text-[#c23b2b]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </form>

            <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await createCommunityEvent(newEvent);
                  setNewEvent({ ...newEvent, title: '', location: '', description: '' });
                  setFeedback({ type: 'ok', text: 'Community volunteer event created.' });
                }}
                className="space-y-3"
              >
                <h3 className="font-display text-lg font-semibold text-stone-900">
                  Organize Community Volunteer Event
                </h3>
                <input
                  type="text"
                  required
                  placeholder="Event Title"
                  value={newEvent.title}
                  onChange={(e) => setNewEvent({ ...newEvent, title: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="District"
                    value={newEvent.district}
                    onChange={(e) => setNewEvent({ ...newEvent, district: e.target.value })}
                    className="px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                  />
                  <select
                    value={newEvent.category}
                    onChange={(e) =>
                      setNewEvent({ ...newEvent, category: e.target.value as EventCategory })
                    }
                    className="px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                  >
                    <option value="Sandbagging">Sandbagging</option>
                    <option value="Evacuation Drill">Evacuation Drill</option>
                    <option value="Relief Camp">Relief Camp</option>
                    <option value="Awareness">Awareness</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Location"
                    value={newEvent.location}
                    onChange={(e) => setNewEvent({ ...newEvent, location: e.target.value })}
                    className="col-span-2 px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder="Cap"
                    value={newEvent.capacity}
                    onChange={(e) =>
                      setNewEvent({ ...newEvent, capacity: Number(e.target.value) })
                    }
                    className="px-3 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                  />
                </div>
                <input
                  type="text"
                  required
                  placeholder="Date & Time"
                  value={newEvent.eventDate}
                  onChange={(e) => setNewEvent({ ...newEvent, eventDate: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                />
                <textarea
                  rows={2}
                  required
                  placeholder="Event briefing..."
                  value={newEvent.description}
                  onChange={(e) => setNewEvent({ ...newEvent, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655]"
                >
                  Create Event
                </button>
              </form>

              <div className="pt-3 border-t border-stone-200 space-y-2">
                <div className="text-xs font-semibold text-stone-900">
                  Event Volunteer Rosters
                </div>
                {events.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between text-xs gap-2">
                    <span className="truncate text-stone-800">
                      {ev.title} ({ev.registeredCount}/{ev.capacity})
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleInspectVolunteers(ev.id)}
                        className="px-2 py-1 rounded bg-stone-100 text-stone-700 hover:bg-stone-200 inline-flex items-center gap-1"
                      >
                        <Users className="w-3 h-3" />
                        Roster
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCommunityEvent(ev.id)}
                        className="text-stone-400 hover:text-[#c23b2b]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {inspectedEventId && (
                  <div className="mt-3 p-3 rounded-lg bg-stone-50 border border-stone-200 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-stone-900">
                      <span>Registered Volunteers ({eventVolunteers.length})</span>
                      <button
                        type="button"
                        onClick={() => setInspectedEventId(null)}
                        className="text-stone-500"
                      >
                        Close
                      </button>
                    </div>
                    {eventVolunteers.length === 0 ? (
                      <p className="text-xs text-stone-500">No volunteers signed up yet.</p>
                    ) : (
                      eventVolunteers.map((v) => (
                        <div key={v.id} className="flex items-center justify-between text-xs gap-2">
                          <span>
                            {v.fullName} · <span className="font-mono">{v.phoneNumber}</span> (
                            {v.rolePreference})
                          </span>
                          <select
                            value={v.attendanceStatus}
                            onChange={async (e) => {
                              const st = e.target.value as
                                | 'registered'
                                | 'checked_in'
                                | 'completed';
                              await updateVolunteerAttendance(inspectedEventId, v.id, st);
                              handleInspectVolunteers(inspectedEventId);
                            }}
                            className="px-2 py-1 bg-white border border-stone-200 rounded"
                          >
                            <option value="registered">Registered</option>
                            <option value="checked_in">Checked In</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shared Photo Lightbox Preview (Reports & River Condition tabs) */}
      {lightboxImageUrl && (
        <div
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 z-50 bg-stone-950/80 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-3xl max-h-[85vh] bg-white rounded-xl p-3 space-y-2"
          >
            <img
              src={lightboxImageUrl}
              alt="Submitted photo preview"
              className="max-h-[75vh] w-auto object-contain rounded-lg"
            />
            <div className="text-right">
              <button
                type="button"
                onClick={() => setLightboxImageUrl(null)}
                className="px-3 py-1.5 min-h-[36px] text-xs font-medium bg-stone-100 hover:bg-stone-200 rounded-md text-stone-800"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
