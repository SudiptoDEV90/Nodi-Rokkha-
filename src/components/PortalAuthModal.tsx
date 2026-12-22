import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Clock,
  LogIn,
  MailCheck,
  RefreshCw,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import {
  BANGLADESH_DIVISIONS,
  BLUEPRINT_LIMITS,
  type PortalProfile,
} from '../types/nodi';
import { saveMyPortalProfile } from '../services/firestoreService';

interface PortalAuthModalProps {
  isOpen: boolean;
  mode: 'login' | 'register' | 'profile';
  user: User | null;
  portalProfile: PortalProfile | null;
  onClose: () => void;
  onSwitchMode: (mode: 'login' | 'register' | 'profile') => void;
  onGoogleSignIn: () => Promise<User | null>;
  onAppleSignIn: () => Promise<User | null>;
  onEmailSignIn: (email: string, password: string) => Promise<User | null>;
  onEmailSignUp: (email: string, password: string, fullName: string) => Promise<User | null>;
  onResendVerification: () => Promise<void>;
  onRefreshVerification: () => Promise<boolean>;
  onPasswordReset: (email: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onProfileSaved: () => Promise<void>;
}

const VOLUNTEER_ROLES = [
  'Community Field Helper (Register Residents)',
  'Embankment & Sandbagging Coordinator',
  'Boat Evacuation & Livestock Crew',
  'Relief Distribution Volunteer',
  'First Aid & Shelter Volunteer',
];

export function PortalAuthModal({
  isOpen,
  mode,
  user,
  portalProfile,
  onClose,
  onSwitchMode,
  onGoogleSignIn,
  onAppleSignIn,
  onEmailSignIn,
  onEmailSignUp,
  onResendVerification,
  onRefreshVerification,
  onPasswordReset,
  onSignOut,
  onProfileSaved,
}: PortalAuthModalProps) {
  // Auth Credentials State (any email + password)
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');

  // Registration & Volunteer Profile State
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('+8801');
  const [division, setDivision] = useState<string>('Rangpur Division');
  const [district, setDistrict] = useState('Gaibandha');
  const [wantsToVolunteer, setWantsToVolunteer] = useState(true);
  const [volunteerRole, setVolunteerRole] = useState(VOLUNTEER_ROLES[0]);
  const [nidNumber, setNidNumber] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setSuccessMsg(null);
    if (portalProfile) {
      setFullName(portalProfile.fullName);
      setPhoneNumber(portalProfile.phoneNumber);
      setDivision(portalProfile.division);
      setDistrict(portalProfile.district);
      setWantsToVolunteer(portalProfile.wantsToVolunteer);
      setVolunteerRole(portalProfile.volunteerRole || VOLUNTEER_ROLES[0]);
      setNidNumber(portalProfile.nidNumber || '');
    } else if (user?.displayName) {
      setFullName(user.displayName);
    }
  }, [portalProfile, user, isOpen, mode]);

  if (!isOpen) return null;

  const validateRegistrationFields = (): boolean => {
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return false;
    }
    if (!BLUEPRINT_LIMITS.PHONE_REGEX.test(phoneNumber.trim())) {
      setError('Enter a valid Bangladesh phone number (e.g. +8801712345678).');
      return false;
    }
    if (district.trim().length < 2) {
      setError('Please enter your district.');
      return false;
    }
    if (wantsToVolunteer && nidNumber.trim() && !BLUEPRINT_LIMITS.NID_REGEX.test(nidNumber.trim())) {
      setError('NID must be 10 to 17 numeric digits.');
      return false;
    }
    return true;
  };

  const persistProfileIfFilled = async () => {
    await saveMyPortalProfile({
      fullName,
      phoneNumber,
      division,
      district,
      wantsToVolunteer,
      volunteerRole,
      nidNumber: nidNumber.trim() || undefined,
    });
    await onProfileSaved();
    setSuccessMsg(
      wantsToVolunteer
        ? 'Registration and regional volunteer application submitted. Check your Bell icon notifications for Admin approval.'
        : 'Your account profile is saved. You can now register riverside residents without email or internet.',
    );
  };

  const handleEmailLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!authEmail.trim() || !authPassword) {
      setError('Enter both your email address and password.');
      return;
    }
    setSaving(true);
    try {
      const signedUser = await onEmailSignIn(authEmail.trim(), authPassword);
      if (signedUser) {
        if (signedUser.emailVerified) {
          onClose();
        } else {
          setSuccessMsg(
            'Signed in! Please verify your email using the link sent to your inbox, then click Refresh Status below.',
          );
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSaving(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setSuccessMsg(null);
    if (!authEmail.trim() || !authEmail.includes('@')) {
      setError('Enter your email address above first so we can send a password reset link.');
      return;
    }
    setSaving(true);
    try {
      await onPasswordReset(authEmail.trim());
      setSuccessMsg(
        'If an account exists for that email address, a password reset link has been sent.',
      );
    } catch {
      setSuccessMsg(
        'If an account exists for that email address, a password reset link has been sent.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRegistrationWithEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!user) {
      if (!authEmail.trim() || !authEmail.includes('@')) {
        setError('Enter a valid email address (Gmail, Yahoo, Outlook, etc.).');
        return;
      }
      if (authPassword.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (!validateRegistrationFields()) return;

      setSaving(true);
      try {
        const createdUser = await onEmailSignUp(authEmail.trim(), authPassword, fullName.trim());
        if (createdUser) {
          if (createdUser.emailVerified) {
            await persistProfileIfFilled();
          } else {
            setSuccessMsg(
              `Account created for ${authEmail.trim()}! We sent a verification link to your email. Click the link in your inbox, then click "I Verified — Complete Registration" below.`,
            );
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to create account.');
      } finally {
        setSaving(false);
      }
      return;
    }

    // Already authenticated -> save/update profile
    if (!user.emailVerified) {
      setError('Please click the verification link sent to your email first, then click Refresh Status.');
      return;
    }
    if (!validateRegistrationFields()) return;

    setSaving(true);
    try {
      await persistProfileIfFilled();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save registration.');
    } finally {
      setSaving(false);
    }
  };

  const handleOAuthRegistration = async (provider: 'google' | 'apple') => {
    setError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const signedUser =
        provider === 'google' ? await onGoogleSignIn() : await onAppleSignIn();
      if (!signedUser) return;

      // If user already filled the form before clicking Google/Apple, save immediately
      if (
        fullName.trim().length >= 2 &&
        BLUEPRINT_LIMITS.PHONE_REGEX.test(phoneNumber.trim()) &&
        district.trim().length >= 2 &&
        signedUser.emailVerified
      ) {
        await persistProfileIfFilled();
      } else if (mode === 'login') {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication could not complete.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/55 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="bg-white border border-stone-200 rounded-t-2xl sm:rounded-xl max-w-xl w-full p-5 sm:p-7 space-y-5 sm:my-8 max-h-[92dvh] overflow-y-auto pb-safe">
        <div className="w-10 h-1 rounded-full bg-stone-300 mx-auto sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-stone-200">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-stone-900">
              {mode === 'login' && !user
                ? 'Login to Nodi Rokkha'
                : mode === 'register'
                  ? 'Register Account & Volunteer'
                  : 'Your Account & Volunteer Status'}
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {mode === 'login' && !user
                ? 'Use Google, Apple, or any email & password'
                : 'Sign up with Google, Apple, or any email, and fill in your regional details'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 flex items-center justify-center text-stone-500 hover:text-stone-900 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Unverified Email Warning Banner */}
        {user && !user.emailVerified && (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 space-y-2.5 text-xs text-amber-900">
            <div className="flex items-center gap-2 font-semibold">
              <MailCheck className="w-4 h-4 text-amber-700" />
              Verify Your Email ({user.email})
            </div>
            <p className="leading-relaxed">
              We sent a verification link to your inbox. Please open that link, then refresh your
              verification status so your profile and volunteer application can be saved securely.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setError(null);
                  setSaving(true);
                  try {
                    const ok = await onRefreshVerification();
                    if (ok) {
                      if (
                        fullName.trim().length >= 2 &&
                        BLUEPRINT_LIMITS.PHONE_REGEX.test(phoneNumber.trim())
                      ) {
                        await persistProfileIfFilled();
                      } else {
                        setSuccessMsg('Email verified! You can now save your profile.');
                      }
                    } else {
                      setError('Email is still unverified. Click the link in your inbox first.');
                    }
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Verification check failed.');
                  } finally {
                    setSaving(false);
                  }
                }}
                className="px-3 py-1.5 font-medium text-white bg-[#0e5a6d] rounded-md inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                I Verified — Complete Registration
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setError(null);
                  try {
                    await onResendVerification();
                    setSuccessMsg(`Verification link re-sent to ${user.email}.`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Unable to resend email.');
                  }
                }}
                className="px-3 py-1.5 font-medium text-stone-800 bg-white border border-stone-200 rounded-md"
              >
                Resend Email
              </button>
            </div>
          </div>
        )}

        {/* Dedicated Login View (only for unauthenticated users) */}
        {mode === 'login' && !user && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleOAuthRegistration('google')}
                className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] transition-colors inline-flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                Continue with Google
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleOAuthRegistration('apple')}
                className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-stone-900 rounded-lg hover:bg-stone-800 transition-colors inline-flex items-center justify-center gap-2"
              >
                Continue with Apple
              </button>
            </div>

            <div className="relative py-1 flex items-center">
              <div className="flex-1 border-t border-stone-200" />
              <span className="px-3 text-[11px] uppercase tracking-wide text-stone-400">
                Or Login with Any Email
              </span>
              <div className="flex-1 border-t border-stone-200" />
            </div>

            <form onSubmit={handleEmailLoginSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-stone-700">Password</label>
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-xs text-[#0e5a6d] hover:underline py-1"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
                />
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

              <button
                type="submit"
                disabled={saving}
                className="w-full px-5 py-2.5 min-h-[44px] text-sm font-medium text-stone-900 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200 disabled:opacity-50"
              >
                {saving ? 'Signing In...' : 'Login with Email & Password'}
              </button>
            </form>

            <div className="text-center text-xs text-stone-500 pt-1">
              Need a new account or want to volunteer?{' '}
              <button
                type="button"
                onClick={() => onSwitchMode('register')}
                className="text-[#0e5a6d] font-medium hover:underline py-1"
              >
                Open Registration Form
              </button>
            </div>
          </div>
        )}

        {/* Authenticated Account Summary */}
        {user && mode === 'profile' && portalProfile && (
          <div className="p-4 rounded-lg bg-stone-50 border border-stone-200 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-stone-900">{portalProfile.fullName}</span>
              <span className="font-mono text-stone-500">{user.email}</span>
            </div>
            <div className="text-stone-600">
              {portalProfile.district}, {portalProfile.division} · {portalProfile.phoneNumber}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <span>Volunteer Status:</span>
              {portalProfile.volunteerStatus === 'approved' ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approved ({portalProfile.volunteerRole})
                </span>
              ) : portalProfile.volunteerStatus === 'pending' ? (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                  <Clock className="w-3.5 h-3.5" />
                  Pending Admin Approval
                </span>
              ) : portalProfile.volunteerStatus === 'rejected' ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#c23b2b]">
                  <XCircle className="w-3.5 h-3.5" />
                  Declined
                </span>
              ) : (
                <span className="text-stone-700 font-medium">Community Helper</span>
              )}
            </div>
          </div>
        )}

        {/* Registration & Volunteer Enrollment Form */}
        {(mode === 'register' || (user && mode === 'profile') || (user && mode === 'login')) && (
          <form onSubmit={handleRegistrationWithEmail} className="space-y-4">
            {!user && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleOAuthRegistration('google')}
                    className="px-3.5 py-2.5 min-h-[44px] text-xs font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] inline-flex items-center justify-center gap-1.5"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Register with Google
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleOAuthRegistration('apple')}
                    className="px-3.5 py-2.5 min-h-[44px] text-xs font-medium text-white bg-stone-900 rounded-lg hover:bg-stone-800 inline-flex items-center justify-center gap-1.5"
                  >
                    Register with Apple
                  </button>
                </div>

                <div className="relative py-0.5 flex items-center">
                  <div className="flex-1 border-t border-stone-200" />
                  <span className="px-2.5 text-[11px] text-stone-400">
                    Or fill the form with any email address
                  </span>
                  <div className="flex-1 border-t border-stone-200" />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Email Address (Any Mail)
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="you@domain.com"
                      className="w-full px-3 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Create Password (min 8 chars)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="Choose a strong password"
                      className="w-full px-3 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full px-3 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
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
                  className="w-full px-3 py-2.5 text-base sm:text-sm font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Division / State
                </label>
                <select
                  value={division}
                  onChange={(e) => setDivision(e.target.value)}
                  className="w-full px-3 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
                >
                  {BANGLADESH_DIVISIONS.map((div) => (
                    <option key={div} value={div}>
                      {div}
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
                  placeholder="e.g. Gaibandha"
                  className="w-full px-3 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
            </div>

            <div className="p-4 rounded-lg bg-stone-50 border border-stone-200 space-y-3">
              <label className="flex items-start gap-2.5 text-xs text-stone-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wantsToVolunteer}
                  onChange={(e) => setWantsToVolunteer(e.target.checked)}
                  className="mt-0.5 w-4 h-4 shrink-0"
                />
                <span>
                  <span className="font-semibold text-stone-900">
                    Join as a Volunteer in my Division &amp; District
                  </span>
                  <span className="block text-stone-500 mt-0.5">
                    Volunteers assist riverside communities and register neighbors without email or
                    internet. Admin approval adds you to the regional roster.
                  </span>
                </span>
              </label>

              {wantsToVolunteer && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium text-stone-700 mb-1">
                      Preferred Volunteer Role
                    </label>
                    <select
                      value={volunteerRole}
                      onChange={(e) => setVolunteerRole(e.target.value)}
                      className="w-full px-3 py-2.5 text-base sm:text-xs bg-white border border-stone-200 rounded-lg"
                    >
                      {VOLUNTEER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-stone-700 mb-1">
                      NID Number (Optional for faster approval)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={17}
                      value={nidNumber}
                      onChange={(e) => setNidNumber(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="10–17 digit NID"
                      className="w-full px-3 py-2.5 text-base sm:text-xs font-mono bg-white border border-stone-200 rounded-lg"
                    />
                  </div>
                </div>
              )}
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

            <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <UserPlus className="w-4 h-4" />
                {user
                  ? saving
                    ? 'Saving...'
                    : portalProfile
                      ? 'Save Profile Updates'
                      : 'Complete Registration'
                  : saving
                    ? 'Creating Account...'
                    : 'Register with Email & Save Details'}
              </button>
              {user && (
                <button
                  type="button"
                  onClick={async () => {
                    await onSignOut();
                    onClose();
                  }}
                  className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-stone-700 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200"
                >
                  Sign Out
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
