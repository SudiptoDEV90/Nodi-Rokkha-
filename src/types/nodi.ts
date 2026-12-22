export type SeverityLevel = 'critical' | 'high' | 'moderate' | 'monitored';
export type VerificationStatus = 'pending' | 'approved' | 'rejected';
export type VolunteerAccountStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type PaymentMethod = 'bKash' | 'Nagad' | 'Card' | 'Bank';
export type PurposeCategory =
  | 'Emergency Food'
  | 'Shelter & Boat Evacuation'
  | 'Sandbag Embankment'
  | 'Livestock Relocation'
  | 'Medical Aid';
export type DonationStatus = 'completed' | 'allocated' | 'delivered';
export type EventCategory = 'Sandbagging' | 'Evacuation Drill' | 'Relief Camp' | 'Awareness';
export type EventStatus = 'upcoming' | 'ongoing' | 'completed';

export const BLUEPRINT_LIMITS = {
  PHONE_REGEX: /^\+?[0-9\-\s]{8,20}$/,
  NID_REGEX: /^[0-9]{10,17}$/,
  MAX_NAME: 120,
  MAX_DISTRICT: 80,
  MAX_OCCUPATION: 80,
  MAX_SUMMARY: 1000,
  MAX_SMS: 600,
} as const;

export const BANGLADESH_DIVISIONS = [
  'Rangpur Division',
  'Rajshahi Division',
  'Dhaka Division',
  'Mymensingh Division',
  'Chattogram Division',
  'Khulna Division',
  'Barishal Division',
  'Sylhet Division',
] as const;

export interface SiteConfig {
  id?: string;
  siteName: string;
  heroHeadline: string;
  heroSubheadline: string;
  missionStatement: string;
  emergencyHotline: string;
  alertBannerText: string;
  alertBannerActive: boolean;
  donationGoalBdt: number;
  smsGatewayMode: 'live_custom_gateway' | 'gateway_preview';
  updatedBy: string;
  updatedAt?: unknown;
}

export interface PortalProfile {
  uid: string;
  email: string;
  fullName: string;
  phoneNumber: string;
  division: string;
  district: string;
  wantsToVolunteer: boolean;
  volunteerRole: string;
  nidNumber?: string;
  volunteerStatus: VolunteerAccountStatus;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PortalNotification {
  id: string;
  recipientUid: string;
  title: string;
  message: string;
  category: 'volunteer_approval' | 'citizen_approval' | 'system_notice';
  isRead: boolean;
  createdAt?: unknown;
}

export interface ErosionZone {
  id: string;
  name: string;
  district: string;
  upazila: string;
  riverName: string;
  timeframe: string;
  conditionSummary: string;
  severity: SeverityLevel;
  physicalScore: number;
  mlRiskScore: number;
  hybridScore: number;
  safetyOverride: boolean;
  hectaresAtRisk: number;
  affectedFamilies: number;
  infrastructureNotes: string;
  latitude: number;
  longitude: number;
  satellitePassDate: string;
  updatedAt?: unknown;
}

export interface CitizenRegistration {
  id: string;
  uid: string;
  registeredByName: string;
  relationshipNote: string;
  fullName: string;
  phoneNumber: string;
  nidNumber: string;
  occupation: string;
  district: string;
  unionName: string;
  householdSize: number;
  zoneId: string;
  verificationStatus: VerificationStatus;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DonationRecord {
  id: string;
  donorUid: string;
  donorDisplayName: string;
  amountBdt: number;
  paymentMethod: PaymentMethod;
  purposeCategory: PurposeCategory;
  targetDistrict: string;
  receiptRef: string;
  paymentSignature: string;
  status: DonationStatus;
  allocationNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ImpactMilestone {
  id: string;
  title: string;
  district: string;
  category: string;
  amountDisbursedBdt: number;
  familiesAssisted: number;
  summary: string;
  loggedAt?: unknown;
}

export interface CommunityEvent {
  id: string;
  title: string;
  district: string;
  location: string;
  eventDate: string;
  category: EventCategory;
  description: string;
  capacity: number;
  registeredCount: number;
  status: EventStatus;
  createdAt?: unknown;
}

export interface EventVolunteer {
  id: string;
  uid: string;
  eventId: string;
  fullName: string;
  phoneNumber: string;
  rolePreference: string;
  attendanceStatus: 'registered' | 'checked_in' | 'completed';
  createdAt?: unknown;
}

export interface AlertLog {
  id: string;
  zoneId: string;
  zoneName: string;
  severity: 'critical' | 'high' | 'moderate';
  banglaMessage: string;
  englishSummary: string;
  recipientCount: number;
  deliveryMode: 'custom_gateway' | 'gateway_preview';
  aiModel: string;
  sentBy: string;
  createdAt?: unknown;
}

export type SituationType =
  | 'Active Riverbank Collapse'
  | 'Rising Water / Flood Threat'
  | 'Embankment Crack / Breach'
  | 'School / Mosque / Clinic at Risk'
  | 'Need Boat Evacuation / Relief'
  | 'Other';

export type SituationUrgency = 'emergency' | 'urgent' | 'observation';
export type SituationReportStatus = 'new' | 'reviewing' | 'dispatched' | 'resolved';

export interface SituationReport {
  id: string;
  reporterName: string;
  phoneOrContact: string;
  district: string;
  upazilaOrUnion: string;
  riverName: string;
  situationType: SituationType;
  urgency: SituationUrgency;
  description: string;
  imageUrls: string[];
  status: SituationReportStatus;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RiverConditionLevel =
  | 'Normal'
  | 'Rising Water'
  | 'Moderate Erosion'
  | 'Severe Erosion'
  | 'Flooding'
  | 'Safe / Receding';

export type RiverConditionModerationStatus = 'pending' | 'approved' | 'rejected';

export interface RiverConditionPost {
  id: string;
  authorUid: string;
  authorName: string;
  riverName: string;
  district: string;
  locationNote: string;
  conditionStatus: RiverConditionLevel;
  title: string;
  content: string;
  imageUrls: string[];
  status: RiverConditionModerationStatus;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CommunitySuggestionStatus = 'pending' | 'approved' | 'rejected';

export interface CommunitySuggestion {
  id: string;
  name: string;
  location: string;
  idea: string;
  status: CommunitySuggestionStatus;
  adminNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

