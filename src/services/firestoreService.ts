import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BASELINE_COMMUNITY_EVENTS,
  BASELINE_EROSION_ZONES,
  BASELINE_IMPACT_MILESTONES,
  DEFAULT_SITE_CONFIG,
} from '../data/seedData';
import type {
  AlertLog,
  CitizenRegistration,
  CommunityEvent,
  CommunitySuggestion,
  CommunitySuggestionStatus,
  DonationRecord,
  ErosionZone,
  EventVolunteer,
  ImpactMilestone,
  PortalNotification,
  PortalProfile,
  RiverConditionLevel,
  RiverConditionModerationStatus,
  RiverConditionPost,
  SiteConfig,
  SituationReport,
  SituationReportStatus,
  SituationType,
  SituationUrgency,
  VerificationStatus,
  VolunteerAccountStatus,
} from '../types/nodi';

export function makeSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

// --- Site Config ---
export async function fetchSiteConfig(): Promise<SiteConfig | null> {
  const path = 'site_config/main';
  try {
    const snap = await getDoc(doc(db, 'site_config', 'main'));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as SiteConfig) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSiteConfig(
  config: Omit<SiteConfig, 'id' | 'updatedAt' | 'updatedBy'>,
): Promise<void> {
  const path = 'site_config/main';
  const uid = auth.currentUser?.uid || 'admin';
  try {
    await setDoc(doc(db, 'site_config', 'main'), {
      siteName: config.siteName.trim().slice(0, 80),
      heroHeadline: config.heroHeadline.trim().slice(0, 160),
      heroSubheadline: config.heroSubheadline.trim().slice(0, 400),
      missionStatement: config.missionStatement.trim().slice(0, 1200),
      emergencyHotline: config.emergencyHotline.trim().slice(0, 40),
      alertBannerText: config.alertBannerText.trim().slice(0, 240),
      alertBannerActive: Boolean(config.alertBannerActive),
      donationGoalBdt: Math.max(1000, Number(config.donationGoalBdt) || 2500000),
      smsGatewayMode:
        config.smsGatewayMode === 'live_custom_gateway'
          ? 'live_custom_gateway'
          : 'gateway_preview',
      updatedBy: uid.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Portal Profile & Volunteer State Registration ---
export async function fetchMyPortalProfile(): Promise<PortalProfile | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const path = `portal_profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'portal_profiles', uid));
    if (!snap.exists()) return null;
    return snap.data() as PortalProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveMyPortalProfile(input: {
  fullName: string;
  phoneNumber: string;
  division: string;
  district: string;
  wantsToVolunteer: boolean;
  volunteerRole: string;
  nidNumber?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');
  const path = `portal_profiles/${user.uid}`;
  try {
    const existingSnap = await getDoc(doc(db, 'portal_profiles', user.uid));
    const existingData = existingSnap.exists() ? (existingSnap.data() as PortalProfile) : null;

    let nextVolunteerStatus: VolunteerAccountStatus = input.wantsToVolunteer ? 'pending' : 'none';
    if (existingData?.volunteerStatus === 'approved' && input.wantsToVolunteer) {
      nextVolunteerStatus = 'approved';
    }

    const payload: Record<string, unknown> = {
      uid: user.uid.slice(0, 128),
      email: (user.email || '').slice(0, 160),
      fullName: input.fullName.trim().slice(0, 120),
      phoneNumber: input.phoneNumber.trim().slice(0, 24),
      division: input.division.trim().slice(0, 80),
      district: input.district.trim().slice(0, 80),
      wantsToVolunteer: Boolean(input.wantsToVolunteer),
      volunteerRole: input.wantsToVolunteer ? input.volunteerRole.trim().slice(0, 80) : 'Helper',
      volunteerStatus: nextVolunteerStatus,
      updatedAt: serverTimestamp(),
      createdAt: existingData?.createdAt ?? serverTimestamp(),
    };

    if (input.nidNumber && input.nidNumber.trim().length > 0) {
      payload.nidNumber = input.nidNumber.trim().slice(0, 24);
    }

    if (existingSnap.exists()) {
      await updateDoc(doc(db, 'portal_profiles', user.uid), payload);
    } else {
      await setDoc(doc(db, 'portal_profiles', user.uid), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllPortalProfilesAdmin(
  onData: (profiles: PortalProfile[]) => void,
): Unsubscribe {
  const path = 'portal_profiles';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as PortalProfile));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function reviewVolunteerProfileAdmin(
  profile: PortalProfile,
  status: 'approved' | 'rejected',
  adminNotes: string,
): Promise<void> {
  const profileRef = doc(db, 'portal_profiles', profile.uid);
  const notifId = makeSafeId('ntf');
  const notifRef = doc(db, 'portal_notifications', notifId);
  try {
    const batch = writeBatch(db);
    batch.update(profileRef, {
      volunteerStatus: status,
      adminNotes: adminNotes.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    batch.set(notifRef, {
      recipientUid: profile.uid,
      title:
        status === 'approved'
          ? `Volunteer Approved — ${profile.district}`
          : 'Volunteer Application Update',
      message:
        status === 'approved'
          ? `Your volunteer registration for ${profile.district} (${profile.division}) as ${profile.volunteerRole} has been approved and added to the portal database.`
          : `Your volunteer application for ${profile.district} was declined. ${adminNotes || ''}`.trim(),
      category: 'volunteer_approval',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `portal_profiles/${profile.uid}`);
  }
}

// --- Portal Notifications ---
export function subscribeMyNotifications(
  uid: string,
  onData: (items: PortalNotification[]) => void,
): Unsubscribe {
  const path = 'portal_notifications';
  const q = query(
    collection(db, path),
    where('recipientUid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(30),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PortalNotification, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const path = `portal_notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'portal_notifications', notificationId), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Erosion Zones ---
export function subscribeErosionZones(
  onData: (zones: ErosionZone[], fromDatabase: boolean) => void,
): Unsubscribe {
  const path = 'erosion_zones';
  const q = query(collection(db, path), orderBy('hybridScore', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        onData([], false);
        return;
      }
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ErosionZone, 'id'>),
      }));
      onData(items, true);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function upsertErosionZone(zone: Omit<ErosionZone, 'updatedAt'>): Promise<void> {
  const safeId = zone.id.replace(/[^a-zA-Z0-9_-]/g, '') || makeSafeId('zone');
  const path = `erosion_zones/${safeId}`;
  try {
    await setDoc(doc(db, 'erosion_zones', safeId), {
      name: zone.name.trim().slice(0, 120),
      district: zone.district.trim().slice(0, 80),
      upazila: zone.upazila.trim().slice(0, 80),
      riverName: zone.riverName.trim().slice(0, 60),
      timeframe: zone.timeframe.trim().slice(0, 80),
      conditionSummary: zone.conditionSummary.trim().slice(0, 1000),
      severity: zone.severity,
      physicalScore: Math.min(100, Math.max(0, Number(zone.physicalScore) || 0)),
      mlRiskScore: Math.min(100, Math.max(0, Number(zone.mlRiskScore) || 0)),
      hybridScore: Math.min(100, Math.max(0, Number(zone.hybridScore) || 0)),
      safetyOverride: Boolean(zone.safetyOverride),
      hectaresAtRisk: Math.max(0, Number(zone.hectaresAtRisk) || 0),
      affectedFamilies: Math.max(0, Number(zone.affectedFamilies) || 0),
      infrastructureNotes: zone.infrastructureNotes.trim().slice(0, 300),
      latitude: Math.min(27, Math.max(20, Number(zone.latitude) || 25.19)),
      longitude: Math.min(93, Math.max(88, Number(zone.longitude) || 89.62)),
      satellitePassDate: zone.satellitePassDate.trim().slice(0, 40) || '2026-06-14',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteErosionZone(zoneId: string): Promise<void> {
  const path = `erosion_zones/${zoneId}`;
  try {
    await deleteDoc(doc(db, 'erosion_zones', zoneId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Citizen Registrations (Single & Multi-Person Batch for Residents Without Email/Internet) ---
export type CitizenRegistrationDraft = Omit<
  CitizenRegistration,
  'id' | 'uid' | 'verificationStatus' | 'createdAt' | 'updatedAt'
>;

export async function submitCitizenRegistrationBatch(
  entries: CitizenRegistrationDraft[],
  statusOverride?: VerificationStatus,
): Promise<string[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required before registering.');
  if (entries.length === 0) throw new Error('Add at least one resident entry.');

  const batch = writeBatch(db);
  const createdIds: string[] = [];

  for (const input of entries) {
    const safeId = makeSafeId('citizen');
    createdIds.push(safeId);
    batch.set(doc(db, 'citizen_registrations', safeId), {
      uid: uid.slice(0, 128),
      registeredByName: (input.registeredByName || auth.currentUser?.displayName || 'Portal Member')
        .trim()
        .slice(0, 120),
      relationshipNote: (input.relationshipNote || 'Self / Family').trim().slice(0, 80),
      fullName: input.fullName.trim().slice(0, 120),
      phoneNumber: input.phoneNumber.trim().slice(0, 24),
      nidNumber: input.nidNumber.trim().slice(0, 24),
      occupation: input.occupation.trim().slice(0, 80),
      district: input.district.trim().slice(0, 80),
      unionName: input.unionName.trim().slice(0, 100),
      householdSize: Math.min(50, Math.max(1, Number(input.householdSize) || 1)),
      zoneId: input.zoneId.trim().slice(0, 128),
      verificationStatus: statusOverride || 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return createdIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'citizen_registrations');
  }
}

export async function fetchMyCitizenRegistrations(): Promise<CitizenRegistration[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'citizen_registrations';
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CitizenRegistration, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeAllCitizensAdmin(
  onData: (citizens: CitizenRegistration[]) => void,
): Unsubscribe {
  const path = 'citizen_registrations';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CitizenRegistration, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function updateCitizenVerification(
  citizen: CitizenRegistration,
  verificationStatus: VerificationStatus,
  adminNotes: string,
): Promise<void> {
  const citizenRef = doc(db, 'citizen_registrations', citizen.id);
  const notifId = makeSafeId('ntf');
  const notifRef = doc(db, 'portal_notifications', notifId);
  try {
    const batch = writeBatch(db);
    batch.update(citizenRef, {
      verificationStatus,
      adminNotes: adminNotes.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    batch.set(notifRef, {
      recipientUid: citizen.uid,
      title:
        verificationStatus === 'approved'
          ? `Resident Approved — ${citizen.fullName}`
          : `Resident Verification Update — ${citizen.fullName}`,
      message:
        verificationStatus === 'approved'
          ? `${citizen.fullName} (${citizen.occupation}, ${citizen.district}) has been NID-verified and added to the Bangla SMS early warning database.`
          : `Verification for ${citizen.fullName} was marked ${verificationStatus}. ${adminNotes || ''}`.trim(),
      category: 'citizen_approval',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `citizen_registrations/${citizen.id}`);
  }
}

export async function deleteCitizenRegistration(citizenId: string): Promise<void> {
  const path = `citizen_registrations/${citizenId}`;
  try {
    await deleteDoc(doc(db, 'citizen_registrations', citizenId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Donations & Real-Time Impact ---
export function subscribeDonations(onData: (donations: DonationRecord[]) => void): Unsubscribe {
  const path = 'donations';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DonationRecord, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function recordVerifiedDonation(
  input: Omit<DonationRecord, 'id' | 'donorUid' | 'status' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const uid = auth.currentUser?.emailVerified ? auth.currentUser.uid : 'guest';
  const safeId = makeSafeId('don');
  const path = `donations/${safeId}`;
  try {
    await setDoc(doc(db, 'donations', safeId), {
      donorUid: uid.slice(0, 128),
      donorDisplayName: input.donorDisplayName.trim().slice(0, 80) || 'Supporter',
      amountBdt: Math.max(10, Math.round(Number(input.amountBdt))),
      paymentMethod: input.paymentMethod,
      purposeCategory: input.purposeCategory,
      targetDistrict: input.targetDistrict.trim().slice(0, 80),
      receiptRef: input.receiptRef.trim().slice(0, 64),
      paymentSignature: input.paymentSignature.trim().slice(0, 128),
      status: 'completed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDonationAllocation(
  donationId: string,
  status: 'completed' | 'allocated' | 'delivered',
  allocationNote: string,
): Promise<void> {
  const path = `donations/${donationId}`;
  try {
    await updateDoc(doc(db, 'donations', donationId), {
      status,
      allocationNote: allocationNote.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeImpactMilestones(
  onData: (milestones: ImpactMilestone[]) => void,
): Unsubscribe {
  const path = 'impact_milestones';
  const q = query(collection(db, path), orderBy('loggedAt', 'desc'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ImpactMilestone, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createImpactMilestone(
  input: Omit<ImpactMilestone, 'id' | 'loggedAt'>,
): Promise<void> {
  const safeId = makeSafeId('imp');
  const path = `impact_milestones/${safeId}`;
  try {
    await setDoc(doc(db, 'impact_milestones', safeId), {
      title: input.title.trim().slice(0, 160),
      district: input.district.trim().slice(0, 80),
      category: input.category.trim().slice(0, 80),
      amountDisbursedBdt: Math.max(0, Number(input.amountDisbursedBdt) || 0),
      familiesAssisted: Math.max(0, Number(input.familiesAssisted) || 0),
      summary: input.summary.trim().slice(0, 600),
      loggedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteImpactMilestone(milestoneId: string): Promise<void> {
  const path = `impact_milestones/${milestoneId}`;
  try {
    await deleteDoc(doc(db, 'impact_milestones', milestoneId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Community Events & Volunteers ---
export function subscribeCommunityEvents(
  onData: (events: CommunityEvent[]) => void,
): Unsubscribe {
  const path = 'community_events';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CommunityEvent, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createCommunityEvent(
  input: Omit<CommunityEvent, 'id' | 'registeredCount' | 'createdAt'>,
): Promise<void> {
  const safeId = makeSafeId('evt');
  const path = `community_events/${safeId}`;
  try {
    await setDoc(doc(db, 'community_events', safeId), {
      title: input.title.trim().slice(0, 140),
      district: input.district.trim().slice(0, 80),
      location: input.location.trim().slice(0, 160),
      eventDate: input.eventDate.trim().slice(0, 40),
      category: input.category,
      description: input.description.trim().slice(0, 800),
      capacity: Math.max(1, Number(input.capacity) || 30),
      registeredCount: 0,
      status: input.status,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCommunityEvent(eventId: string): Promise<void> {
  const path = `community_events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'community_events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function registerForCommunityEvent(params: {
  eventId: string;
  fullName: string;
  phoneNumber: string;
  rolePreference: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in first to join a volunteer event.');

  const volunteerRef = doc(db, 'community_events', params.eventId, 'volunteers', uid);
  const eventRef = doc(db, 'community_events', params.eventId);

  try {
    const existing = await getDoc(volunteerRef);
    if (existing.exists()) {
      throw new Error('You are already registered as a volunteer for this event.');
    }

    const batch = writeBatch(db);
    batch.set(volunteerRef, {
      uid: uid.slice(0, 128),
      eventId: params.eventId.slice(0, 128),
      fullName: params.fullName.trim().slice(0, 120),
      phoneNumber: params.phoneNumber.trim().slice(0, 24),
      rolePreference: params.rolePreference.trim().slice(0, 80),
      attendanceStatus: 'registered',
      createdAt: serverTimestamp(),
    });
    batch.update(eventRef, {
      registeredCount: increment(1),
    });
    await batch.commit();
  } catch (error) {
    if (error instanceof Error && error.message.includes('already registered')) {
      throw error;
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `community_events/${params.eventId}/volunteers/${uid}`,
    );
  }
}

export async function fetchEventVolunteersAdmin(eventId: string): Promise<EventVolunteer[]> {
  const path = `community_events/${eventId}/volunteers`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<EventVolunteer, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateVolunteerAttendance(
  eventId: string,
  volunteerId: string,
  attendanceStatus: 'registered' | 'checked_in' | 'completed',
): Promise<void> {
  const path = `community_events/${eventId}/volunteers/${volunteerId}`;
  try {
    await updateDoc(doc(db, 'community_events', eventId, 'volunteers', volunteerId), {
      attendanceStatus,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Alert Logs ---
export function subscribeAlertLogs(onData: (logs: AlertLog[]) => void): Unsubscribe {
  const path = 'alert_logs';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AlertLog, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function logDispatchedAlert(
  input: Omit<AlertLog, 'id' | 'sentBy' | 'createdAt'>,
): Promise<void> {
  const uid = auth.currentUser?.uid || 'admin';
  const safeId = makeSafeId('alrt');
  const path = `alert_logs/${safeId}`;
  try {
    await setDoc(doc(db, 'alert_logs', safeId), {
      zoneId: input.zoneId.trim().slice(0, 128),
      zoneName: input.zoneName.trim().slice(0, 120),
      severity: input.severity,
      banglaMessage: input.banglaMessage.trim().slice(0, 600),
      englishSummary: input.englishSummary.trim().slice(0, 600),
      recipientCount: Math.max(0, Number(input.recipientCount) || 0),
      deliveryMode: input.deliveryMode,
      aiModel: input.aiModel.trim().slice(0, 60),
      sentBy: uid.slice(0, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// --- Explicit Admin Baseline Seeding (<= 10 core documents in 1 batch) ---
export async function seedBaselineDatabase(): Promise<void> {
  const uid = auth.currentUser?.uid || 'admin';
  const batch = writeBatch(db);

  batch.set(doc(db, 'site_config', 'main'), {
    ...DEFAULT_SITE_CONFIG,
    updatedBy: uid.slice(0, 128),
    updatedAt: serverTimestamp(),
  });

  for (const z of BASELINE_EROSION_ZONES.slice(0, 5)) {
    const { id, ...rest } = z;
    batch.set(doc(db, 'erosion_zones', id), {
      ...rest,
      updatedAt: serverTimestamp(),
    });
  }

  for (const m of BASELINE_IMPACT_MILESTONES.slice(0, 2)) {
    const { id, ...rest } = m;
    batch.set(doc(db, 'impact_milestones', id), {
      ...rest,
      loggedAt: serverTimestamp(),
    });
  }

  for (const e of BASELINE_COMMUNITY_EVENTS.slice(0, 2)) {
    const { id, ...rest } = e;
    batch.set(doc(db, 'community_events', id), {
      ...rest,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'baseline_seed_batch');
  }
}

// --- Public Contact & River Situation Reports (No Login Required) ---
export async function submitSituationReport(input: {
  reporterName: string;
  phoneOrContact: string;
  district: string;
  upazilaOrUnion: string;
  riverName: string;
  situationType: SituationType;
  urgency: SituationUrgency;
  description: string;
  imageUrls: string[];
}): Promise<string> {
  const safeId = makeSafeId('rep');
  const path = `situation_reports/${safeId}`;
  try {
    await setDoc(doc(db, 'situation_reports', safeId), {
      reporterName: input.reporterName.trim().slice(0, 120),
      phoneOrContact: input.phoneOrContact.trim().slice(0, 80),
      district: input.district.trim().slice(0, 80),
      upazilaOrUnion: input.upazilaOrUnion.trim().slice(0, 120),
      riverName: input.riverName.trim().slice(0, 60),
      situationType: input.situationType,
      urgency: input.urgency,
      description: input.description.trim().slice(0, 2000),
      imageUrls: input.imageUrls.slice(0, 3).map((u) => String(u).slice(0, 300)),
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeSituationReportsAdmin(
  onData: (reports: SituationReport[]) => void,
): Unsubscribe {
  const path = 'situation_reports';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SituationReport, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function updateSituationReportStatusAdmin(
  reportId: string,
  status: SituationReportStatus,
  adminNotes: string,
): Promise<void> {
  const path = `situation_reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'situation_reports', reportId), {
      status,
      adminNotes: adminNotes.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSituationReportAdmin(reportId: string): Promise<void> {
  const path = `situation_reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'situation_reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- River Condition Daily Community Posts (Registered Submit -> Admin Approve -> Public Display) ---
function sortByCreatedAtDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const getMs = (val: unknown): number => {
      if (!val) return 0;
      if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      if (typeof val === 'object' && val !== null && 'seconds' in val) {
        return Number((val as { seconds: number }).seconds) * 1000;
      }
      const parsed = Date.parse(String(val));
      return Number.isNaN(parsed) ? 0 : parsed;
    };
    return getMs(b.createdAt) - getMs(a.createdAt);
  });
}

export async function submitRiverConditionPost(input: {
  authorName: string;
  riverName: string;
  district: string;
  locationNote: string;
  conditionStatus: RiverConditionLevel;
  title: string;
  content: string;
  imageUrls: string[];
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please log in to share a River Condition update.');
  if (!user.emailVerified) {
    throw new Error('Please verify your email address before posting.');
  }

  const safeId = makeSafeId('rc');
  const path = `river_conditions/${safeId}`;
  try {
    await setDoc(doc(db, 'river_conditions', safeId), {
      authorUid: user.uid.slice(0, 128),
      authorName: (input.authorName || user.displayName || 'Community Member').trim().slice(0, 120),
      riverName: input.riverName.trim().slice(0, 60),
      district: input.district.trim().slice(0, 80),
      locationNote: input.locationNote.trim().slice(0, 160),
      conditionStatus: input.conditionStatus,
      title: input.title.trim().slice(0, 140),
      content: input.content.trim().slice(0, 2000),
      imageUrls: input.imageUrls.slice(0, 4).map((u) => String(u).slice(0, 300)),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeApprovedRiverConditions(
  onData: (posts: RiverConditionPost[]) => void,
): Unsubscribe {
  const path = 'river_conditions';
  const q = query(collection(db, path), where('status', '==', 'approved'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RiverConditionPost, 'id'>),
      }));
      onData(sortByCreatedAtDesc(items));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeMyRiverConditions(
  uid: string,
  onData: (posts: RiverConditionPost[]) => void,
): Unsubscribe {
  const path = 'river_conditions';
  const q = query(collection(db, path), where('authorUid', '==', uid), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RiverConditionPost, 'id'>),
      }));
      onData(sortByCreatedAtDesc(items));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeAllRiverConditionsAdmin(
  onData: (posts: RiverConditionPost[]) => void,
): Unsubscribe {
  const path = 'river_conditions';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RiverConditionPost, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function reviewRiverConditionAdmin(
  post: RiverConditionPost,
  status: RiverConditionModerationStatus,
  adminNotes: string,
): Promise<void> {
  const postRef = doc(db, 'river_conditions', post.id);
  const notifId = makeSafeId('ntf');
  const notifRef = doc(db, 'portal_notifications', notifId);
  try {
    const batch = writeBatch(db);
    batch.update(postRef, {
      status,
      adminNotes: adminNotes.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    if (status === 'approved' || status === 'rejected') {
      batch.set(notifRef, {
        recipientUid: post.authorUid,
        title:
          status === 'approved'
            ? `River Condition Post Published — ${post.riverName}`
            : `River Condition Post Update — ${post.riverName}`,
        message:
          status === 'approved'
            ? `Your update "${post.title}" has been verified by an administrator and is now live in the River Condition feed.`
            : `Your update "${post.title}" was not published. ${adminNotes || ''}`.trim(),
        category: 'system_notice',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `river_conditions/${post.id}`);
  }
}

export async function deleteRiverConditionPost(postId: string): Promise<void> {
  const path = `river_conditions/${postId}`;
  try {
    await deleteDoc(doc(db, 'river_conditions', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Community Prevention Suggestions (Insert-only public; Admin-only read/review/delete) ---
export async function submitCommunitySuggestion(input: {
  name: string;
  location: string;
  idea: string;
}): Promise<string> {
  const safeId = makeSafeId('sug');
  const path = `community_suggestions/${safeId}`;
  try {
    await setDoc(doc(db, 'community_suggestions', safeId), {
      name: input.name.trim().slice(0, 100),
      location: input.location.trim().slice(0, 120),
      idea: input.idea.trim().slice(0, 1000),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeCommunitySuggestionsAdmin(
  onData: (items: CommunitySuggestion[]) => void,
): Unsubscribe {
  const path = 'community_suggestions';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CommunitySuggestion, 'id'>),
        })),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function reviewCommunitySuggestionAdmin(
  suggestionId: string,
  status: CommunitySuggestionStatus,
  adminNotes: string,
): Promise<void> {
  const path = `community_suggestions/${suggestionId}`;
  try {
    await updateDoc(doc(db, 'community_suggestions', suggestionId), {
      status,
      adminNotes: adminNotes.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCommunitySuggestionAdmin(suggestionId: string): Promise<void> {
  const path = `community_suggestions/${suggestionId}`;
  try {
    await deleteDoc(doc(db, 'community_suggestions', suggestionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

