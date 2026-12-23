import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Camera,
  ChevronDown,
  Globe,
  HeartHandshake,
  MapPin,
  Menu,
  MessageSquarePlus,
  Shield,
  UserPlus,
  Waves,
  X,
} from 'lucide-react';
import { useLanguage } from './context/LanguageContext';
import {
  appleProvider,
  auth,
  createUserWithEmailAndPassword,
  googleProvider,
  PRIMARY_ADMIN_EMAIL,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  testFirestoreConnection,
  updateProfile,
} from './lib/firebase';
import {
  BASELINE_COMMUNITY_EVENTS,
  BASELINE_EROSION_ZONES,
  BASELINE_IMPACT_MILESTONES,
  DEFAULT_SITE_CONFIG,
} from './data/seedData';
import {
  fetchMyPortalProfile,
  fetchSiteConfig,
  subscribeAlertLogs,
  subscribeApprovedRiverConditions,
  subscribeCommunityEvents,
  subscribeDonations,
  subscribeErosionZones,
  subscribeImpactMilestones,
  subscribeMyNotifications,
} from './services/firestoreService';
import type {
  AlertLog,
  CommunityEvent,
  DonationRecord,
  ErosionZone,
  ImpactMilestone,
  PortalNotification,
  PortalProfile,
  RiverConditionPost,
  SiteConfig,
} from './types/nodi';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ObservatorySection } from './components/ObservatorySection';
import { CitizenPortalSection } from './components/CitizenPortalSection';
import { DonationImpactSection } from './components/DonationImpactSection';
import { VolunteerEventsSection } from './components/VolunteerEventsSection';
import { RiverConditionSection } from './components/RiverConditionSection';
import { ContactReportSection } from './components/ContactReportSection';
import { PreventionSolutionsPage } from './components/PreventionSolutionsPage';
import { OurTeamPage } from './components/OurTeamPage';
import { AdminCmsPanel } from './components/AdminCmsPanel';
import { PortalAuthModal } from './components/PortalAuthModal';
import { NotificationsModal } from './components/NotificationsModal';
import { LogoIntroSplash, shouldShowLogoIntro } from './components/LogoIntroSplash';

function formatFirebaseAuthError(err: unknown, providerLabel: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : '';
  if (code === 'auth/operation-not-allowed') {
    return `${providerLabel} sign-in is not enabled yet in Firebase Authentication. Enable it in Firebase Console → Authentication → Sign-in method, or continue with Google Sign-In.`;
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account already exists with this email. Please switch to Login.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a few minutes before trying again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Sign-in popup was closed before completing.';
  }
  return 'Authentication could not complete. Please verify your details and try again.';
}

export default function App() {
  const { language, isTranslating, toggleLanguage } = useLanguage();
  const [showIntro, setShowIntro] = useState<boolean>(() => shouldShowLogoIntro());
  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [viewMode, setViewMode] = useState<'portal' | 'register' | 'prevention' | 'team' | 'admin'>('portal');
  const [aboutMenuOpen, setAboutMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const aboutMenuRef = useRef<HTMLDivElement | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'profile'>('login');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [portalProfile, setPortalProfile] = useState<PortalProfile | null>(null);
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);

  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [dbZones, setDbZones] = useState<ErosionZone[]>([]);
  const [zonesInDatabase, setZonesInDatabase] = useState(false);
  const [donations, setDonations] = useState<DonationRecord[]>([]);
  const [dbMilestones, setDbMilestones] = useState<ImpactMilestone[]>([]);
  const [dbEvents, setDbEvents] = useState<CommunityEvent[]>([]);
  const [eventsInDatabase, setEventsInDatabase] = useState(false);
  const [alertLogs, setAlertLogs] = useState<AlertLog[]>([]);
  const [riverConditions, setRiverConditions] = useState<RiverConditionPost[]>([]);

  const [preselectedZoneId, setPreselectedZoneId] = useState<string | undefined>(undefined);
  const [preselectedDistrict, setPreselectedDistrict] = useState<string | undefined>(undefined);
  const [heroImgError, setHeroImgError] = useState(false);

  const loadSiteConfig = async () => {
    try {
      const cfg = await fetchSiteConfig();
      if (cfg) setSiteConfig(cfg);
    } catch {
      // Keep default config if unseeded
    }
  };

  const loadPortalProfile = async () => {
    try {
      const profile = await fetchMyPortalProfile();
      setPortalProfile(profile);
    } catch {
      setPortalProfile(null);
    }
  };

  useEffect(() => {
    testFirestoreConnection();
    loadSiteConfig();

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser && currentUser.emailVerified) {
        loadPortalProfile();
      } else {
        setPortalProfile(null);
        setNotifications([]);
      }
    });

    const unsubZones = subscribeErosionZones((items, fromDb) => {
      setDbZones(items);
      setZonesInDatabase(fromDb);
    });
    const unsubDonations = subscribeDonations(setDonations);
    const unsubMilestones = subscribeImpactMilestones(setDbMilestones);
    const unsubEvents = subscribeCommunityEvents((items) => {
      setDbEvents(items);
      setEventsInDatabase(items.length > 0);
    });
    const unsubAlerts = subscribeAlertLogs(setAlertLogs);
    const unsubRiverConditions = subscribeApprovedRiverConditions(setRiverConditions);

    return () => {
      unsubAuth();
      unsubZones();
      unsubDonations();
      unsubMilestones();
      unsubEvents();
      unsubAlerts();
      unsubRiverConditions();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const unsubNotifs = subscribeMyNotifications(user.uid, setNotifications);
    return () => unsubNotifs();
  }, [authReady, user?.uid, user?.emailVerified]);

  useEffect(() => {
    if (!aboutMenuOpen && !mobileMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (aboutMenuOpen && aboutMenuRef.current && !aboutMenuRef.current.contains(event.target as Node)) {
        setAboutMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAboutMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [aboutMenuOpen, mobileMenuOpen]);

  const handleGoogleSignIn = async (): Promise<User | null> => {
    setAuthError(null);
    try {
      const res = await signInWithPopup(auth, googleProvider);
      return res.user;
    } catch (err) {
      const msg = formatFirebaseAuthError(err, 'Google');
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const handleAppleSignIn = async (): Promise<User | null> => {
    setAuthError(null);
    try {
      const res = await signInWithPopup(auth, appleProvider);
      return res.user;
    } catch (err) {
      const msg = formatFirebaseAuthError(err, 'Apple');
      throw new Error(msg);
    }
  };

  const handleEmailSignIn = async (email: string, password: string): Promise<User | null> => {
    setAuthError(null);
    try {
      const res = await signInWithEmailAndPassword(auth, email, password);
      return res.user;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err, 'Email/Password'));
    }
  };

  const handleEmailSignUp = async (
    email: string,
    password: string,
    fullName: string,
  ): Promise<User | null> => {
    setAuthError(null);
    try {
      const res = await createUserWithEmailAndPassword(auth, email, password);
      if (fullName) {
        await updateProfile(res.user, { displayName: fullName });
      }
      if (!res.user.emailVerified) {
        await sendEmailVerification(res.user);
      }
      return res.user;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err, 'Email/Password'));
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  };

  const handleRefreshVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    setUser(refreshed);
    if (refreshed.emailVerified) {
      await loadPortalProfile();
    }
    return refreshed.emailVerified;
  };

  const handlePasswordReset = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err, 'Email/Password'));
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setPortalProfile(null);
    setNotifications([]);
    if (viewMode === 'admin') setViewMode('portal');
  };

  const openAuthModal = (mode: 'login' | 'register' | 'profile') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  };

  const isAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL,
  );

  const unreadNotifications = notifications.filter((n) => !n.isRead).length;
  const zones = zonesInDatabase ? dbZones : BASELINE_EROSION_ZONES;
  const milestones = dbMilestones.length > 0 ? dbMilestones : BASELINE_IMPACT_MILESTONES;
  const events = dbEvents.length > 0 ? dbEvents : BASELINE_COMMUNITY_EVENTS;

  const openDedicatedPage = (mode: 'register' | 'prevention' | 'team') => {
    setAboutMenuOpen(false);
    setMobileMenuOpen(false);
    setViewMode(mode);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToSection = (sectionId: string) => {
    setAboutMenuOpen(false);
    setMobileMenuOpen(false);
    setViewMode('portal');
    setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  return (
    <ErrorBoundary>
      {showIntro && <LogoIntroSplash onComplete={handleIntroComplete} />}
      <div className="min-h-screen flex flex-col bg-[#f7f5f0] text-stone-900 pb-20 lg:pb-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-40 w-full bg-[#f7f5f0]/95 backdrop-blur-sm border-b border-stone-200">
          <div className="w-full max-w-[1520px] mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setMobileMenuOpen(false);
                setViewMode('portal');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex items-center gap-1.5 sm:gap-2 font-display text-[15px] sm:text-lg xl:text-xl font-semibold tracking-tight text-stone-900 whitespace-nowrap min-w-0 shrink"
            >
              <img
                src="/assets/logo/nodi_icon_tight.png"
                alt="Nodi Rokkha logo"
                className="h-7 sm:h-8 lg:h-9 w-auto object-contain shrink-0"
              />
              <span className="truncate">{siteConfig.siteName}</span>
            </a>

            <nav
              aria-label="Primary navigation"
              className="hidden xl:flex items-center gap-3 2xl:gap-5 text-[13px] 2xl:text-sm font-medium text-stone-600 min-w-0"
            >
              <button
                type="button"
                onClick={() => navigateToSection('observatory')}
                className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Observatory
              </button>
              <button
                type="button"
                onClick={() => openDedicatedPage('register')}
                className={`hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'register' ? 'text-[#0e5a6d] font-semibold underline' : ''
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('donate')}
                className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Relief Fund
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('volunteers')}
                className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Volunteers
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('river-condition')}
                className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                River Condition
              </button>
              <button
                type="button"
                onClick={() => openDedicatedPage('prevention')}
                className={`hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'prevention' ? 'text-[#0e5a6d] font-semibold underline' : ''
                }`}
              >
                <span className="2xl:hidden">Prevention</span>
                <span className="hidden 2xl:inline">Prevention &amp; Solutions</span>
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('contact')}
                className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Contact
              </button>
              <div ref={aboutMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-expanded={aboutMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setAboutMenuOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1 hover:text-stone-900 transition-colors whitespace-nowrap ${
                    viewMode === 'team' ? 'text-[#0e5a6d] font-semibold' : ''
                  }`}
                >
                  <span>About</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      aboutMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {aboutMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-48 rounded-lg bg-white border border-stone-200 shadow-lg py-1 z-50"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openDedicatedPage('team')}
                      className={`w-full text-left px-3.5 py-2 text-xs font-medium hover:bg-stone-100 transition-colors ${
                        viewMode === 'team' ? 'text-[#0e5a6d] bg-[#0e5a6d]/5' : 'text-stone-700'
                      }`}
                    >
                      Our Team
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openDedicatedPage('prevention')}
                      className={`2xl:hidden w-full text-left px-3.5 py-2 text-xs font-medium hover:bg-stone-100 transition-colors ${
                        viewMode === 'prevention' ? 'text-[#0e5a6d] bg-[#0e5a6d]/5' : 'text-stone-700'
                      }`}
                    >
                      Prevention &amp; Solutions
                    </button>
                  </div>
                )}
              </div>
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden sm:flex items-center gap-1.5 sm:gap-2">
                {!authReady ? (
                  <span className="text-xs text-stone-400 whitespace-nowrap">Loading...</span>
                ) : user ? (
                  <>
                    {!isAdmin && (
                      <button
                        type="button"
                        onClick={() => openAuthModal('profile')}
                        className="px-2.5 sm:px-3 py-2 min-h-[38px] text-xs font-medium text-stone-800 bg-white border border-stone-200 rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0"
                      >
                        {portalProfile?.fullName?.split(' ')[0] ||
                          user.displayName?.split(' ')[0] ||
                          'Profile'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="px-2.5 sm:px-3 py-2 min-h-[38px] text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0"
                    >
                      Sign Out
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => openAuthModal('login')}
                      className="px-2.5 sm:px-3 py-2 min-h-[38px] text-xs font-medium text-stone-800 bg-white border border-stone-200 rounded-lg hover:bg-stone-100 transition-colors whitespace-nowrap shrink-0"
                    >
                      Login
                    </button>
                    <button
                      type="button"
                      onClick={() => openAuthModal('register')}
                      className="px-2.5 sm:px-3 py-2 min-h-[38px] text-xs font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] transition-colors whitespace-nowrap shrink-0"
                    >
                      Register
                    </button>
                  </>
                )}
              </div>

              {/* Whole-Site English / Bangla Language Toggle */}
              <button
                type="button"
                data-no-translate="true"
                onClick={toggleLanguage}
                aria-label={language === 'en' ? 'Switch website language to Bangla' : 'Switch website language to English'}
                title={language === 'en' ? 'বাংলায় দেখুন' : 'View in English'}
                className={`px-2 sm:px-2.5 min-h-[38px] flex items-center gap-1 sm:gap-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  language === 'bn'
                    ? 'bg-[#0e5a6d] text-white border-[#0e5a6d]'
                    : 'bg-white text-stone-800 border-stone-200 hover:bg-stone-100'
                }`}
              >
                <Globe className={`w-3.5 h-3.5 shrink-0 ${isTranslating ? 'animate-spin' : ''}`} />
                <span className="font-bengali">{language === 'en' ? 'বাংলা' : 'EN'}</span>
              </button>

              {/* Dedicated Bell Icon for Notifications */}
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                aria-label="View Notifications"
                title="Notifications"
                className="relative min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border bg-white text-stone-700 border-stone-200 hover:text-stone-900 hover:bg-stone-100 transition-colors shrink-0"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#c23b2b] text-white font-mono text-[10px] leading-4 text-center tabular-nums">
                    {unreadNotifications}
                  </span>
                )}
              </button>

              {/* Shield Icon exclusively for Admin CMS Login — always visible on every screen size */}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setViewMode(viewMode === 'admin' ? 'portal' : 'admin');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-label="Admin CMS Login"
                title="Admin CMS Login"
                className={`min-w-[38px] min-h-[38px] px-2 flex items-center justify-center gap-1.5 rounded-lg border transition-colors shrink-0 ${
                  viewMode === 'admin'
                    ? 'bg-[#0e5a6d] text-white border-[#0e5a6d]'
                    : 'bg-white text-stone-700 border-stone-200 hover:text-stone-900 hover:bg-stone-100'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span className="hidden 2xl:inline text-xs font-semibold whitespace-nowrap">CMS</span>
              </button>

              {/* Mobile / Tablet / Compact Laptop Navigation Drawer Toggle */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                className="xl:hidden min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border bg-white text-stone-700 border-stone-200 hover:text-stone-900 hover:bg-stone-100 transition-colors shrink-0"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Slide-down Responsive Navigation Drawer (Phones, Tablets & Compact Laptops < 1280px) */}
          {mobileMenuOpen && (
            <div className="xl:hidden border-t border-stone-200 bg-white shadow-lg">
              <div className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 py-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm font-medium text-stone-700">
                  <button
                    type="button"
                    onClick={() => navigateToSection('observatory')}
                    className="text-left px-3 py-2.5 rounded-lg hover:bg-stone-100 transition-colors"
                  >
                    Observatory
                  </button>
                  <button
                    type="button"
                    onClick={() => openDedicatedPage('register')}
                    className={`text-left px-3 py-2.5 rounded-lg hover:bg-stone-100 transition-colors ${
                      viewMode === 'register' ? 'text-[#0e5a6d] bg-[#0e5a6d]/5 font-semibold' : ''
                    }`}
                  >
                    Register Residents
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection('donate')}
                    className="text-left px-3 py-2.5 rounded-lg hover:bg-stone-100 transition-colors"
                  >
                    Relief Fund
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection('volunteers')}
                    className="text-left px-3 py-2.5 rounded-lg hover:bg-stone-100 transition-colors"
                  >
                    Volunteers
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection('river-condition')}
                    className="text-left px-3 py-2.5 rounded-lg hover:bg-stone-100 transition-colors"
                  >
                    River Condition
                  </button>
                  <button
                    type="button"
                    onClick={() => openDedicatedPage('prevention')}
                    className={`text-left px-3 py-2.5 rounded-lg hover:bg-stone-100 transition-colors ${
                      viewMode === 'prevention' ? 'text-[#0e5a6d] bg-[#0e5a6d]/5 font-semibold' : ''
                    }`}
                  >
                    Prevention &amp; Solutions
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToSection('contact')}
                    className="text-left px-3 py-2.5 rounded-lg hover:bg-stone-100 transition-colors"
                  >
                    Contact / Report
                  </button>
                  <button
                    type="button"
                    onClick={() => openDedicatedPage('team')}
                    className={`text-left px-3 py-2.5 rounded-lg hover:bg-stone-100 transition-colors ${
                      viewMode === 'team' ? 'text-[#0e5a6d] bg-[#0e5a6d]/5 font-semibold' : ''
                    }`}
                  >
                    Our Team
                  </button>
                </div>

                <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex sm:hidden items-center gap-2 flex-1">
                    {!authReady ? (
                      <span className="text-xs text-stone-400">Loading...</span>
                    ) : user ? (
                      <>
                        {!isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setMobileMenuOpen(false);
                              openAuthModal('profile');
                            }}
                            className="flex-1 px-3 py-2.5 text-xs font-medium text-stone-800 bg-white border border-stone-200 rounded-lg"
                          >
                            {portalProfile?.fullName?.split(' ')[0] ||
                              user.displayName?.split(' ')[0] ||
                              'Profile'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            handleSignOut();
                          }}
                          className="flex-1 px-3 py-2.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg"
                        >
                          Sign Out
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            openAuthModal('login');
                          }}
                          className="flex-1 px-3 py-2.5 text-xs font-medium text-stone-800 bg-white border border-stone-200 rounded-lg"
                        >
                          Login
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            openAuthModal('register');
                          }}
                          className="flex-1 px-3 py-2.5 text-xs font-medium text-white bg-[#0e5a6d] rounded-lg"
                        >
                          Register
                        </button>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setViewMode(viewMode === 'admin' ? 'portal' : 'admin');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                      viewMode === 'admin'
                        ? 'bg-[#0e5a6d] text-white border-[#0e5a6d]'
                        : 'bg-stone-50 text-stone-800 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <Shield className="w-4 h-4" />
                    <span>Admin CMS</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </header>

        {authError && (
          <div className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            <div className="p-3 rounded-lg bg-[#c23b2b]/8 border border-[#c23b2b]/25 text-xs text-[#8f2418]">
              {authError}
            </div>
          </div>
        )}

        {viewMode === 'admin' ? (
          <main className="flex-1">
            <AdminCmsPanel
              user={user}
              isAdmin={isAdmin}
              siteConfig={siteConfig}
              zones={zones}
              zonesInDatabase={zonesInDatabase}
              donations={donations}
              milestones={milestones}
              events={events}
              onAdminSignIn={async () => {
                await handleGoogleSignIn();
              }}
              onSignOut={handleSignOut}
              onBackToPortal={() => setViewMode('portal')}
              onSiteConfigUpdated={loadSiteConfig}
            />
          </main>
        ) : viewMode === 'register' ? (
          <main className="flex-1">
            <CitizenPortalSection
              user={user}
              portalProfile={portalProfile}
              zones={zones}
              zonesInDatabase={zonesInDatabase}
              preselectedZoneId={preselectedZoneId}
              onOpenPortalAuth={(mode) => openAuthModal(mode)}
              onBackToPortal={() => {
                setViewMode('portal');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </main>
        ) : viewMode === 'prevention' ? (
          <main className="flex-1">
            <PreventionSolutionsPage
              onBackToPortal={() => {
                setViewMode('portal');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateToRegister={() => openDedicatedPage('register')}
            />
          </main>
        ) : viewMode === 'team' ? (
          <main className="flex-1">
            <OurTeamPage
              onBackToPortal={() => {
                setViewMode('portal');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </main>
        ) : (
          <main id="top" className="flex-1">
            {/* CMS Priority Alert Strip */}
            {siteConfig.alertBannerActive && siteConfig.alertBannerText && (
              <div className="bg-[#111b1e] text-stone-100 border-b border-stone-800">
                <div className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4 text-xs">
                  <div className="flex items-start sm:items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                    <span className="leading-snug">{siteConfig.alertBannerText}</span>
                  </div>
                  <span className="font-mono tabular-nums text-stone-300 whitespace-nowrap shrink-0 pl-5 sm:pl-0">
                    Hotline: {siteConfig.emergencyHotline}
                  </span>
                </div>
              </div>
            )}

            {/* Editorial Hero Section */}
            <section className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-10 lg:pt-12 pb-8 sm:pb-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-between gap-5 sm:gap-6 py-1 sm:py-2">
                  <div className="space-y-3 sm:space-y-4">
                    <p className="text-xs font-medium tracking-wide text-stone-500">
                      AI Riverbank Erosion Early Warning · Jamuna, Padma, Meghna &amp; Teesta
                    </p>
                    <h1 className="font-display text-[1.85rem] sm:text-4xl lg:text-[2.75rem] xl:text-5xl leading-[1.14] font-semibold text-stone-900 tracking-tight text-balance">
                      {siteConfig.heroHeadline}
                    </h1>
                    <p className="text-sm sm:text-base text-stone-600 leading-relaxed max-w-2xl">
                      {siteConfig.heroSubheadline}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => openDedicatedPage('register')}
                      className="w-full sm:w-auto px-5 py-3 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] transition-colors sm:whitespace-nowrap text-center"
                    >
                      Register Residents for SMS Alerts
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToSection('contact')}
                      className="w-full sm:w-auto px-5 py-3 min-h-[44px] text-sm font-medium text-stone-800 bg-white border border-stone-200 rounded-lg hover:bg-stone-100 transition-colors sm:whitespace-nowrap text-center"
                    >
                      Report River Situation (No Login)
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="h-full min-h-[210px] sm:min-h-[280px] rounded-xl overflow-hidden border border-stone-200 bg-stone-200">
                    {!heroImgError ? (
                      <img
                        src="/src/assets/images/hero_jamuna_erosion_1797425576240.jpg"
                        alt="Jamuna Riverbank in Gaibandha Bangladesh with traditional boats and riverside settlements"
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgError(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full min-h-[210px] sm:min-h-[280px] bg-gradient-to-br from-[#0e5a6d]/20 to-stone-200 flex items-center justify-center">
                        <Waves className="w-10 h-10 text-[#0e5a6d]" />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 4-Column Operational Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-7 sm:mt-8 pt-6 sm:pt-8 border-t border-stone-200">
                <div>
                  <div className="text-xs text-stone-500">CEGIS 2026 Worst-Hit Site</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-stone-900 mt-1">
                    Gaibandha · 223 ha
                  </div>
                  <div className="text-xs text-stone-600 mt-0.5">
                    2 schools, 3 mosques, 1 clinic at risk
                  </div>
                </div>
                <div>
                  <div className="text-xs text-stone-500">Hybrid Risk Architecture</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-stone-900 mt-1">
                    Physical + ML Override
                  </div>
                  <div className="text-xs text-stone-600 mt-0.5">
                    Never under-warns severe bank retreat
                  </div>
                </div>
                <div>
                  <div className="text-xs text-stone-500">Last-Mile Delivery</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-[#0e5a6d] mt-1">
                    Bangla SMS &amp; IVR
                  </div>
                  <div className="text-xs text-stone-600 mt-0.5">
                    Works on any basic feature phone
                  </div>
                </div>
                <div>
                  <div className="text-xs text-stone-500">Emergency Dispatch Line</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-stone-900 mt-1">
                    {siteConfig.emergencyHotline}
                  </div>
                  <div className="text-xs text-stone-600 mt-0.5">
                    {siteConfig.missionStatement.slice(0, 68)}...
                  </div>
                </div>
              </div>
            </section>

            {/* Section 1: Interactive Bangladesh Erosion Observatory */}
            <ObservatorySection
              zones={zones}
              alertLogs={alertLogs}
              onNavigateToRegister={(zoneId) => {
                setPreselectedZoneId(zoneId);
                openDedicatedPage('register');
              }}
              onNavigateToDonate={(district) => {
                setPreselectedDistrict(district);
                navigateToSection('donate');
              }}
            />

            {/* Section 3: Secure Relief Donations & Real-Time Impact Tracking */}
            <DonationImpactSection
              user={user}
              donations={donations}
              milestones={milestones}
              donationGoalBdt={siteConfig.donationGoalBdt}
              preselectedDistrict={preselectedDistrict}
              onRequestSignIn={async () => openAuthModal('login')}
            />

            {/* Section 4: Community Volunteer Mobilization */}
            <VolunteerEventsSection
              user={user}
              events={events}
              eventsInDatabase={eventsInDatabase}
              onRequestSignIn={async () => openAuthModal('login')}
            />

            {/* Section 5: River Condition (Admin-Verified Daily Community Updates) */}
            <RiverConditionSection
              user={user}
              portalProfile={portalProfile}
              approvedPosts={riverConditions}
              zones={zones}
              onOpenPortalAuth={(mode) => openAuthModal(mode)}
            />

            {/* Section 6: Public Contact & River Situation Reports (No Login Required + Photos) */}
            <ContactReportSection
              zones={zones}
              emergencyHotline={siteConfig.emergencyHotline}
            />
          </main>
        )}

        {/* Separate Login / Registration Modal */}
        <PortalAuthModal
          isOpen={authModalOpen}
          mode={authModalMode}
          user={user}
          portalProfile={portalProfile}
          onClose={() => setAuthModalOpen(false)}
          onSwitchMode={setAuthModalMode}
          onGoogleSignIn={handleGoogleSignIn}
          onAppleSignIn={handleAppleSignIn}
          onEmailSignIn={handleEmailSignIn}
          onEmailSignUp={handleEmailSignUp}
          onResendVerification={handleResendVerification}
          onRefreshVerification={handleRefreshVerification}
          onPasswordReset={handlePasswordReset}
          onSignOut={handleSignOut}
          onProfileSaved={loadPortalProfile}
        />

        {/* Dedicated Bell Icon Notifications Modal */}
        <NotificationsModal
          isOpen={notificationsOpen}
          isSignedIn={Boolean(user)}
          notifications={notifications}
          onClose={() => setNotificationsOpen(false)}
        />

        {/* Quiet Institutional Footer */}
        <footer className="border-t border-stone-200 bg-white mt-8 sm:mt-12">
          <div className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-stone-500">
            <div className="flex items-center gap-2.5">
              <img
                src="/assets/logo/nodi_icon_tight.png"
                alt="Nodi Rokkha logo"
                className="h-6 w-auto object-contain shrink-0"
              />
              <div>
                <span className="font-semibold text-stone-900">{siteConfig.siteName}</span> ·
                Riverbank Erosion Early Warning &amp; Humanitarian Relief · Source: CEGIS 2026 &amp;
                Sentinel-2
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-5 sm:gap-6">
              <button
                type="button"
                onClick={() => navigateToSection('observatory')}
                className="hover:text-stone-900 py-1"
              >
                Observatory
              </button>
              <button
                type="button"
                onClick={() => openDedicatedPage('register')}
                className="hover:text-stone-900 py-1"
              >
                Register Residents
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('donate')}
                className="hover:text-stone-900 py-1"
              >
                Transparency Ledger
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('river-condition')}
                className="hover:text-stone-900 py-1"
              >
                River Condition
              </button>
              <button
                type="button"
                onClick={() => openDedicatedPage('prevention')}
                className="hover:text-stone-900 py-1"
              >
                Prevention &amp; Solutions
              </button>
              <button
                type="button"
                onClick={() => navigateToSection('contact')}
                className="hover:text-stone-900 py-1"
              >
                Contact / Report
              </button>
              <button
                type="button"
                onClick={() => openDedicatedPage('team')}
                className="hover:text-stone-900 py-1"
              >
                Our Team
              </button>
            </div>
          </div>
        </footer>

        {/* Mobile Bottom Thumb-Navigation Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-white/95 backdrop-blur-md border-t border-stone-200 grid grid-cols-6"
        >
          <button
            type="button"
            onClick={() => navigateToSection('observatory')}
            className="flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium text-stone-600 active:text-[#0e5a6d]"
          >
            <MapPin className="w-4 h-4" />
            <span>Map</span>
          </button>
          <button
            type="button"
            onClick={() => openDedicatedPage('register')}
            className={`flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium ${
              viewMode === 'register' ? 'text-[#0e5a6d] font-semibold' : 'text-stone-600 active:text-[#0e5a6d]'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>Register</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToSection('donate')}
            className="flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium text-stone-600 active:text-[#0e5a6d]"
          >
            <HeartHandshake className="w-4 h-4" />
            <span>Donate</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToSection('volunteers')}
            className="flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium text-stone-600 active:text-[#0e5a6d]"
          >
            <Calendar className="w-4 h-4" />
            <span>Events</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToSection('river-condition')}
            className="flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium text-stone-600 active:text-[#0e5a6d]"
          >
            <Camera className="w-4 h-4" />
            <span>River</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToSection('contact')}
            className="flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium text-[#0e5a6d]"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>Report</span>
          </button>
        </nav>
      </div>
    </ErrorBoundary>
  );
}
