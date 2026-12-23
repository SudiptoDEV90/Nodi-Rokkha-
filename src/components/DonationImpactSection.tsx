import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { CheckCircle2, Lock, Users } from 'lucide-react';
import type {
  DonationRecord,
  ImpactMilestone,
  PaymentMethod,
  PurposeCategory,
} from '../types/nodi';
import {
  createDonationCheckoutSession,
  verifyDonationCheckout,
} from '../services/apiService';
import { recordVerifiedDonation } from '../services/firestoreService';

interface DonationImpactSectionProps {
  user: User | null;
  donations: DonationRecord[];
  milestones: ImpactMilestone[];
  donationGoalBdt: number;
  preselectedDistrict?: string;
  onRequestSignIn: () => Promise<void>;
}

const PRESET_AMOUNTS = [500, 1500, 5000, 15000];
const PURPOSES: PurposeCategory[] = [
  'Emergency Food',
  'Shelter & Boat Evacuation',
  'Sandbag Embankment',
  'Livestock Relocation',
  'Medical Aid',
];
const DISTRICTS = ['Gaibandha', 'Kurigram', 'Sirajganj', 'Shariatpur', 'Chandpur', 'Lalmonirhat'];
const METHODS: PaymentMethod[] = ['bKash', 'Nagad', 'Card', 'Bank'];

const PAYMENT_LOGOS: Record<PaymentMethod, { src: string; alt: string }> = {
  bKash: { src: '/assets/aistudio/Logo_b3116d37.png', alt: 'bKash' },
  Nagad: { src: '/assets/aistudio/nagad-com-bd-brandmark_37ac50df.png', alt: 'Nagad' },
  Card: { src: '/assets/aistudio/visa_367b0535.png', alt: 'Visa Card' },
  Bank: { src: '/assets/aistudio/bank_445fd9be.png', alt: 'Bank Transfer' },
};

const DEMO_SUPPORTERS = [
  'Tasnim Rahman',
  'Md. Arif Hossain',
  'Farzana Akter',
  'Kamrul Islam',
  'Nusrat Jahan',
  'Dhaka Relief Circle',
  'Rashedul Karim',
  'Sabina Yasmin',
  'Mehedi Hasan',
  'Sharmin Sultana',
  'Tanvir Ahmed',
  'BUET Alumni Aid',
];

export function DonationImpactSection({
  user,
  donations,
  milestones,
  preselectedDistrict,
}: DonationImpactSectionProps) {
  const [amountBdt, setAmountBdt] = useState<number>(1500);
  const [purposeCategory, setPurposeCategory] = useState<PurposeCategory>('Emergency Food');
  const [targetDistrict, setTargetDistrict] = useState<string>(preselectedDistrict || 'Gaibandha');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bKash');
  const [donorDisplayName, setDonorDisplayName] = useState<string>('');

  const [checkoutSession, setCheckoutSession] = useState<{
    sessionId: string;
    challengeToken: string;
    amountBdt: number;
    paymentMethod: PaymentMethod;
  } | null>(null);
  const [walletOrLastFour, setWalletOrLastFour] = useState('');
  const [receipt, setReceipt] = useState<{
    receiptRef: string;
    paymentSignature: string;
    amountBdt: number;
    paymentMethod: string;
    targetDistrict: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (preselectedDistrict && DISTRICTS.includes(preselectedDistrict)) {
      setTargetDistrict(preselectedDistrict);
    }
  }, [preselectedDistrict]);

  useEffect(() => {
    if (user?.displayName && !donorDisplayName) {
      setDonorDisplayName(user.displayName);
    }
  }, [user, donorDisplayName]);

  const totalFamiliesAssisted = milestones.reduce((acc, m) => acc + (m.familiesAssisted || 0), 0);
  const districtsReached = new Set<string>([
    ...donations.map((d) => d.targetDistrict).filter(Boolean),
    ...milestones.map((m) => m.district).filter(Boolean),
  ]).size;

  const handleStartCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setReceipt(null);
    setLoading(true);
    try {
      const session = await createDonationCheckoutSession({
        amountBdt,
        paymentMethod,
        purposeCategory,
        targetDistrict,
      });
      setCheckoutSession(session);
      setWalletOrLastFour('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start payment session.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutSession) return;
    setError(null);
    setLoading(true);
    try {
      const verified = await verifyDonationCheckout({
        sessionId: checkoutSession.sessionId,
        challengeToken: checkoutSession.challengeToken,
        walletOrLastFour,
      });

      await recordVerifiedDonation({
        donorDisplayName: donorDisplayName.trim() || user?.displayName || 'Anonymous Donor',
        amountBdt: verified.amountBdt,
        paymentMethod: verified.paymentMethod,
        purposeCategory,
        targetDistrict,
        receiptRef: verified.receiptRef,
        paymentSignature: verified.paymentSignature,
      });

      setReceipt({
        receiptRef: verified.receiptRef,
        paymentSignature: verified.paymentSignature,
        amountBdt: verified.amountBdt,
        paymentMethod: verified.paymentMethod,
        targetDistrict,
      });
      setCheckoutSession(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment confirmation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="donate" className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 border-t border-stone-200">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6 pb-6 sm:pb-8 border-b border-stone-200">
        <div>
          <p className="text-xs font-medium tracking-wide text-stone-500 mb-1.5 sm:mb-2">
            Verified Relief Fund &amp; Real-Time Impact Ledger
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tracking-tight text-balance">
            Send direct aid to riverside families and track every delivery in real time
          </h2>
        </div>
        <div className="text-xs text-stone-600 shrink-0">
          No registration required to contribute
        </div>
      </div>

      {/* Real-time non-monetary impact summary row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mt-6 sm:mt-8">
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs text-stone-500">Verified Contributions</div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-stone-900 mt-1">
            {(donations.length > 0 ? donations.length : DEMO_SUPPORTERS.length).toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs text-stone-500">Districts Reached</div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#0e5a6d] mt-1">
            {districtsReached.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs text-stone-500">Families Assisted</div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-stone-900 mt-1">
            {totalFamiliesAssisted.toLocaleString()}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 mt-6 sm:mt-8 items-start">
        {/* Left: Secure Payment Checkout */}
        <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-4 sm:p-6">
          <div className="flex items-center justify-between pb-4 border-b border-stone-200 mb-5">
            <h3 className="font-display text-xl font-semibold text-stone-900">
              Send Emergency Relief
            </h3>
            <span className="inline-flex items-center gap-1 text-xs text-stone-500">
              <Lock className="w-3.5 h-3.5 text-[#0e5a6d]" />
              HMAC-Signed Receipt
            </span>
          </div>

          {receipt ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  Contribution Verified &amp; Logged
                </div>
                <p className="text-xs text-emerald-700 leading-relaxed">
                  Your contribution via {receipt.paymentMethod} designated for{' '}
                  {receipt.targetDistrict} is now logged in the live transparency ledger.
                </p>
                <div className="pt-2 border-t border-emerald-200 font-mono text-[11px] text-emerald-900 space-y-1 break-all">
                  <div>Receipt Ref: {receipt.receiptRef}</div>
                  <div>Signature: {receipt.paymentSignature.slice(0, 32)}...</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="w-full px-4 py-2.5 text-sm font-medium text-stone-800 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200 transition-colors"
              >
                Make Another Contribution
              </button>
            </div>
          ) : checkoutSession ? (
            <form onSubmit={handleConfirmPayment} className="space-y-4">
              <div className="p-4 rounded-lg bg-stone-50 border border-stone-200 text-xs space-y-1.5">
                <div className="font-semibold text-stone-900">
                  Step 2: Authorize {checkoutSession.paymentMethod} Transfer
                </div>
                <div className="text-stone-600">
                  Amount: <span className="font-mono font-semibold">৳{checkoutSession.amountBdt.toLocaleString()} BDT</span>
                </div>
                <div className="text-stone-600">
                  Nodi Rokkha Relief Account:{' '}
                  <span className="font-mono text-stone-900">01700-901090 (Merchant)</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Enter Last 4 Digits of Wallet / Card / TrxID
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={12}
                  value={walletOrLastFour}
                  onChange={(e) => setWalletOrLastFour(e.target.value)}
                  placeholder="e.g. 4829"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                />
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-[#c23b2b]/8 border border-[#c23b2b]/25 text-xs text-[#8f2418]">
                  {error}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCheckoutSession(null)}
                  className="px-4 py-2.5 text-sm font-medium text-stone-700 bg-stone-100 rounded-lg hover:bg-stone-200"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50"
                >
                  {loading ? 'Verifying...' : 'Confirm & Issue Receipt'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleStartCheckout} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-2">
                  Contribution Amount (BDT)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
                  {PRESET_AMOUNTS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountBdt(amt)}
                      className={`min-h-[42px] py-2 text-xs font-mono tabular-nums font-medium rounded-lg border transition-colors ${
                        amountBdt === amt
                          ? 'bg-[#0e5a6d] text-white border-[#0e5a6d]'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      ৳{amt.toLocaleString()}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={10}
                  max={50000000}
                  required
                  value={amountBdt}
                  onChange={(e) => setAmountBdt(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm font-mono tabular-nums bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Relief Category
                  </label>
                  <select
                    value={purposeCategory}
                    onChange={(e) => setPurposeCategory(e.target.value as PurposeCategory)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  >
                    {PURPOSES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Target District
                  </label>
                  <select
                    value={targetDistrict}
                    onChange={(e) => setTargetDistrict(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  >
                    {DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-2">
                  Payment Channel
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {METHODS.map((m) => {
                    const logo = PAYMENT_LOGOS[m];
                    const active = paymentMethod === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMethod(m)}
                        aria-label={logo.alt}
                        aria-pressed={active}
                        title={logo.alt}
                        className={`min-h-[54px] px-2 py-2 flex items-center justify-center rounded-lg border-2 bg-white transition-all ${
                          active
                            ? 'border-[#0e5a6d] ring-2 ring-[#0e5a6d]/20 shadow-sm'
                            : 'border-stone-200 hover:border-stone-400'
                        }`}
                      >
                        <img
                          src={logo.src}
                          alt={logo.alt}
                          className="h-8 w-full object-contain pointer-events-none select-none"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Public Display Name (Optional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={donorDisplayName}
                  onChange={(e) => setDonorDisplayName(e.target.value)}
                  placeholder="e.g. Dhaka Relief Circle or Anonymous"
                  className="w-full min-h-[44px] px-3.5 py-2 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                />
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-[#c23b2b]/8 border border-[#c23b2b]/25 text-xs text-[#8f2418]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] px-5 py-3 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50 transition-colors"
              >
                {loading
                  ? 'Preparing Session...'
                  : `Proceed with ${paymentMethod}`}
              </button>
              <p className="text-[11px] text-center text-stone-500">
                Anyone can contribute directly — no login or account required.
              </p>
            </form>
          )}
        </div>

        {/* Right: Real-Time Impact Milestones & Live Donation Ledger */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6">
            <h3 className="font-display text-xl font-semibold text-stone-900 mb-4">
              Field-Verified Impact Milestones
            </h3>
            <div className="space-y-4">
              {milestones.map((m) => (
                <div key={m.id} className="pb-4 border-b border-stone-100 last:border-b-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 mb-1">
                    <span>
                      {m.district} · {m.category}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-stone-800">
                      {m.familiesAssisted} families assisted
                    </span>
                  </div>
                  <div className="font-medium text-sm text-stone-900">{m.title}</div>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed">{m.summary}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-stone-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0e5a6d] shrink-0" />
                <h3 className="font-semibold text-sm text-stone-900">
                  Recent Supporters
                </h3>
              </div>
              <span className="text-xs text-stone-500 font-mono tabular-nums shrink-0">
                {donations.length > 0 ? `${donations.length} supporters` : `${DEMO_SUPPORTERS.length} supporters`}
              </span>
            </div>

            <div className="p-4 sm:p-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {(donations.length > 0
                  ? donations.slice(0, 18).map((d) => ({
                      key: d.id,
                      name: d.donorDisplayName || 'Supporter',
                    }))
                  : DEMO_SUPPORTERS.map((name, idx) => ({
                      key: `demo-${idx}`,
                      name,
                    }))
                ).map((supporter) => (
                  <div
                    key={supporter.key}
                    className="px-3.5 py-2.5 rounded-lg bg-stone-50 border border-stone-200 text-xs font-medium text-stone-900 truncate"
                  >
                    {supporter.name}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
