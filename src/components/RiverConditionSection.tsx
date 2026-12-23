import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  Lock,
  MapPin,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  ErosionZone,
  PortalProfile,
  RiverConditionLevel,
  RiverConditionPost,
} from '../types/nodi';
import { uploadRiverConditionImage } from '../services/apiService';
import {
  deleteRiverConditionPost,
  submitRiverConditionPost,
  subscribeMyRiverConditions,
} from '../services/firestoreService';

interface RiverConditionSectionProps {
  user: User | null;
  portalProfile: PortalProfile | null;
  approvedPosts: RiverConditionPost[];
  zones: ErosionZone[];
  onOpenPortalAuth: (mode: 'login' | 'register' | 'profile') => void;
}

interface PendingImage {
  id: string;
  name: string;
  dataUrl: string;
  sizeKb: number;
}

const RIVERS = ['Jamuna', 'Padma', 'Meghna', 'Teesta', 'Brahmaputra', 'Surma', 'Kushiyara', 'Other'];

const CONDITION_LEVELS: RiverConditionLevel[] = [
  'Normal',
  'Rising Water',
  'Moderate Erosion',
  'Severe Erosion',
  'Flooding',
  'Safe / Receding',
];

function getConditionStyle(level: RiverConditionLevel): string {
  switch (level) {
    case 'Severe Erosion':
    case 'Flooding':
      return 'bg-[#c23b2b]/12 text-[#9b271a] border-[#c23b2b]/25';
    case 'Moderate Erosion':
    case 'Rising Water':
      return 'bg-amber-100/80 text-amber-900 border-amber-200';
    case 'Safe / Receding':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200';
  }
}

function formatPostDate(val: unknown): string {
  if (!val) return 'Just now';
  let ms = 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    ms = Number((val as { toMillis: () => number }).toMillis());
  } else if (typeof val === 'object' && val !== null && 'seconds' in val) {
    ms = Number((val as { seconds: number }).seconds) * 1000;
  } else {
    const parsed = Date.parse(String(val));
    ms = Number.isNaN(parsed) ? 0 : parsed;
  }
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

async function compressImageToDataUrl(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Only JPG, PNG, or WebP photos are supported.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image compression is unavailable in this browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function RiverConditionSection({
  user,
  portalProfile,
  approvedPosts,
  zones,
  onOpenPortalAuth,
}: RiverConditionSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [riverFilter, setRiverFilter] = useState<string>('All');
  const [conditionFilter, setConditionFilter] = useState<string>('All');
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  // Logged-in author's own submissions (pending, approved, rejected)
  const [myPosts, setMyPosts] = useState<RiverConditionPost[]>([]);

  // Composer form state
  const [title, setTitle] = useState('');
  const [riverName, setRiverName] = useState('Jamuna');
  const [district, setDistrict] = useState(
    portalProfile?.district || zones[0]?.district || 'Gaibandha',
  );
  const [locationNote, setLocationNote] = useState('');
  const [conditionStatus, setConditionStatus] = useState<RiverConditionLevel>('Rising Water');
  const [content, setContent] = useState('');
  const [images, setImages] = useState<PendingImage[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (portalProfile?.district) {
      setDistrict((prev) => prev || portalProfile.district);
    }
  }, [portalProfile?.district]);

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setMyPosts([]);
      return;
    }
    const unsub = subscribeMyRiverConditions(user.uid, setMyPosts);
    return () => unsub();
  }, [user?.uid, user?.emailVerified]);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);

    const remainingSlots = 4 - images.length;
    if (remainingSlots <= 0) {
      setError('You can attach up to 4 photos per daily River Condition post.');
      return;
    }

    const picked = Array.from(files).slice(0, remainingSlots);
    try {
      const processed: PendingImage[] = [];
      for (const file of picked) {
        if (file.size > 15 * 1024 * 1024) {
          throw new Error(`"${file.name}" exceeds 15 MB before compression.`);
        }
        const dataUrl = await compressImageToDataUrl(file);
        const approxBytes = Math.round((dataUrl.length * 3) / 4);
        processed.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          dataUrl,
          sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
        });
      }
      setImages((prev) => [...prev, ...processed]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach image.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (title.trim().length < 3) {
      setError('Please enter a short headline describing today’s river condition.');
      return;
    }
    if (district.trim().length < 2) {
      setError('Please specify the district name.');
      return;
    }
    if (content.trim().length < 10) {
      setError('Please write at least a brief update about water levels, bank status, or conditions.');
      return;
    }

    setSubmitting(true);
    try {
      const uploadedUrls: string[] = [];
      for (const img of images) {
        const res = await uploadRiverConditionImage(img.dataUrl);
        uploadedUrls.push(res.url);
      }

      const authorName =
        portalProfile?.fullName?.trim() ||
        user?.displayName?.trim() ||
        user?.email?.split('@')[0] ||
        'Community Member';

      await submitRiverConditionPost({
        authorName,
        riverName,
        district,
        locationNote,
        conditionStatus,
        title,
        content,
        imageUrls: uploadedUrls,
      });

      setTitle('');
      setLocationNote('');
      setContent('');
      setImages([]);
      setSuccessMsg(
        'Your River Condition update was submitted for admin verification. Once approved, it will appear publicly on the website.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit your update.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    setDeletingId(postId);
    setError(null);
    try {
      await deleteRiverConditionPost(postId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete post.');
    } finally {
      setDeletingId(null);
    }
  };

  const visiblePosts = approvedPosts.filter((post) => {
    if (riverFilter !== 'All' && post.riverName !== riverFilter) return false;
    if (conditionFilter !== 'All' && post.conditionStatus !== conditionFilter) return false;
    return true;
  });

  const isVerifiedMember = Boolean(user && user.emailVerified);

  return (
    <section
      id="river-condition"
      className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 border-t border-stone-200 scroll-mt-20"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 sm:mb-8">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium tracking-wide text-[#0e5a6d] inline-flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5" />
            Verified Daily Ground Updates
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tracking-tight">
            River Condition
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Registered community members can share daily photos and updates from riverbanks across
            Bangladesh. Every post is verified by an administrator before it is published here.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 text-xs text-stone-600 bg-white border border-stone-200 rounded-lg px-3.5 py-2 self-start md:self-auto shrink-0">
          <ShieldCheck className="w-4 h-4 text-[#0e5a6d] shrink-0" />
          <span className="font-mono tabular-nums font-medium text-stone-900">
            {approvedPosts.length}
          </span>
          <span>Admin-Verified Posts</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
        {/* Left: Public Approved Community Feed */}
        <div className="lg:col-span-7 space-y-5">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {['All', ...RIVERS].map((river) => {
                const active = riverFilter === river;
                return (
                  <button
                    key={river}
                    type="button"
                    onClick={() => setRiverFilter(river)}
                    className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#0e5a6d] text-white border-[#0e5a6d]'
                        : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {river}
                  </button>
                );
              })}
            </div>

            <select
              aria-label="Filter by river condition"
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              className="px-3 py-2 min-h-[38px] text-base sm:text-xs bg-white border border-stone-200 rounded-lg text-stone-700 shrink-0"
            >
              <option value="All">All Conditions</option>
              {CONDITION_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </div>

          {visiblePosts.length === 0 ? (
            <div className="bg-white border border-dashed border-stone-300 rounded-xl p-8 sm:p-12 text-center space-y-2.5">
              <Camera className="w-8 h-8 text-stone-400 mx-auto" />
              <h3 className="font-display text-lg font-semibold text-stone-900">
                {approvedPosts.length === 0
                  ? 'No verified updates published yet'
                  : 'No updates match your current filters'}
              </h3>
              <p className="text-xs sm:text-sm text-stone-500 max-w-md mx-auto">
                {approvedPosts.length === 0
                  ? 'Registered members can submit today’s river photos and conditions using the form. Once an admin approves a post, it appears here.'
                  : 'Try switching back to All rivers or All conditions to see more verified posts.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visiblePosts.map((post) => {
                const isOwner = Boolean(user && user.uid === post.authorUid);
                return (
                  <article
                    key={post.id}
                    className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 text-[11px] font-medium border rounded-md ${getConditionStyle(
                              post.conditionStatus,
                            )}`}
                          >
                            {post.conditionStatus}
                          </span>
                          <span className="text-xs text-stone-500 inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 shrink-0" />
                            {post.riverName} · {post.district}
                            {post.locationNote ? ` (${post.locationNote})` : ''}
                          </span>
                        </div>
                        <h3 className="font-display text-lg sm:text-xl font-semibold text-stone-900 leading-snug">
                          {post.title}
                        </h3>
                      </div>

                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => handleDeletePost(post.id)}
                          disabled={deletingId === post.id}
                          title="Delete your post"
                          aria-label="Delete your post"
                          className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-stone-200 text-stone-500 hover:text-[#c23b2b] hover:bg-stone-50 shrink-0 disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <p className="text-sm text-stone-700 leading-relaxed whitespace-pre-wrap">
                      {post.content}
                    </p>

                    {post.imageUrls &&
                      post.imageUrls.filter((u) =>
                        /^\/api\/river-conditions\/images\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(u),
                      ).length > 0 && (
                        <div
                          className={`grid gap-2.5 pt-1 ${
                            post.imageUrls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                          }`}
                        >
                          {post.imageUrls
                            .filter((u) =>
                              /^\/api\/river-conditions\/images\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(
                                u,
                              ),
                            )
                            .map((url, idx) => (
                          <button
                            key={`${post.id}-photo-${idx}`}
                            type="button"
                            onClick={() => setLightboxImageUrl(url)}
                            className="group relative rounded-lg overflow-hidden border border-stone-200 bg-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0e5a6d]"
                          >
                            <img
                              src={url}
                              alt={`${post.riverName} condition photo ${idx + 1} in ${post.district}`}
                              loading="lazy"
                              className={`w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] ${
                                post.imageUrls.length === 1 ? 'h-56 sm:h-72' : 'h-36 sm:h-48'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                      <span className="inline-flex items-center gap-1.5 font-medium text-stone-700">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#0e5a6d]" />
                        {post.authorName} · Verified by Admin
                      </span>
                      <span className="font-mono tabular-nums">{formatPostDate(post.createdAt)}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Post Composer (Registered Users Only) + Your Submissions */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-xl font-semibold text-stone-900">
                Share Daily River Update
              </h3>
              <p className="text-xs text-stone-500 leading-relaxed">
                Post today’s water level, riverbank erosion observations, or up to 4 photos. Only
                registered members can post; admins verify every submission before publishing.
              </p>
            </div>

            {!user ? (
              <div className="p-4 sm:p-5 rounded-xl bg-stone-50 border border-stone-200 space-y-3.5 text-center">
                <Lock className="w-7 h-7 text-[#0e5a6d] mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-stone-900">
                    Registered Account Required
                  </p>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Anyone can browse verified River Condition updates, but you must log in or
                    register an account to upload images and daily content.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1 justify-center">
                  <button
                    type="button"
                    onClick={() => onOpenPortalAuth('login')}
                    className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-stone-800 bg-white border border-stone-200 rounded-lg hover:bg-stone-100"
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortalAuth('register')}
                    className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655]"
                  >
                    Register to Post
                  </button>
                </div>
              </div>
            ) : !isVerifiedMember ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3 text-xs text-amber-900">
                <p className="font-semibold text-sm">Verify Your Email to Post</p>
                <p className="leading-relaxed">
                  Your account ({user.email}) needs email verification before submitting River
                  Condition posts or photos.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenPortalAuth('profile')}
                  className="w-full px-4 py-2.5 min-h-[44px] text-xs font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655]"
                >
                  Open Profile &amp; Verify Email
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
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

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Update Headline
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    placeholder="e.g. Fast current rising near Fulchhari Ghat"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">River</label>
                    <select
                      value={riverName}
                      onChange={(e) => setRiverName(e.target.value)}
                      className="w-full px-3 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                    >
                      {RIVERS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Condition Status
                    </label>
                    <select
                      value={conditionStatus}
                      onChange={(e) => setConditionStatus(e.target.value as RiverConditionLevel)}
                      className="w-full px-3 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                    >
                      {CONDITION_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {level}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      District
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      placeholder="e.g. Gaibandha"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Ghat / Char / Union (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      placeholder="e.g. Erendabari Char"
                      value={locationNote}
                      onChange={(e) => setLocationNote(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Daily Observation &amp; Details
                  </label>
                  <textarea
                    required
                    rows={4}
                    maxLength={2000}
                    placeholder="Describe today's water height, riverbank cracks, erosion distance, boat movement, or nearby households..."
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                  <div className="text-[11px] text-stone-400 text-right mt-0.5 font-mono">
                    {content.length}/2000
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-stone-700">
                      Photos (Optional, up to 4)
                    </label>
                    <span className="text-[11px] text-stone-400 font-mono">
                      {images.length}/4 added
                    </span>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(e) => handleFilesSelected(e.target.files)}
                    className="hidden"
                  />

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={images.length >= 4}
                    className="w-full px-3.5 py-3 min-h-[44px] border border-dashed border-stone-300 rounded-lg bg-stone-50 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                  >
                    <ImagePlus className="w-4 h-4 text-[#0e5a6d]" />
                    Attach Riverbank Photos (JPG, PNG, WebP)
                  </button>

                  {images.length > 0 && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      {images.map((img) => (
                        <div
                          key={img.id}
                          className="relative rounded-lg overflow-hidden border border-stone-200 bg-stone-100"
                        >
                          <img
                            src={img.dataUrl}
                            alt={img.name}
                            className="w-full h-24 object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setImages((prev) => prev.filter((item) => item.id !== img.id))
                            }
                            aria-label={`Remove ${img.name}`}
                            className="absolute top-1.5 right-1.5 p-1 rounded-full bg-stone-900/75 text-white hover:bg-[#c23b2b]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                          <div className="px-2 py-1 text-[10px] font-mono text-stone-600 bg-white truncate">
                            {img.sizeKb} KB
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full px-4 py-3 min-h-[44px] text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50 transition-colors"
                >
                  {submitting
                    ? 'Uploading & Submitting...'
                    : 'Submit for Admin Verification'}
                </button>
              </form>
            )}
          </div>

          {/* Logged-in User's Own Moderation Status List */}
          {isVerifiedMember && myPosts.length > 0 && (
            <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-3">
              <h4 className="font-display text-lg font-semibold text-stone-900">
                Your Submissions ({myPosts.length})
              </h4>
              <div className="divide-y divide-stone-100">
                {myPosts.map((post) => (
                  <div key={post.id} className="py-3 first:pt-1 last:pb-0 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-stone-900 truncate">{post.title}</div>
                        <div className="text-stone-500">
                          {post.riverName} · {post.district} · {formatPostDate(post.createdAt)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        disabled={deletingId === post.id}
                        title="Delete submission"
                        className="p-1.5 rounded text-stone-400 hover:text-[#c23b2b] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 font-medium">
                      {post.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approved &amp; Published
                        </span>
                      ) : post.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 text-[#c23b2b]">
                          <XCircle className="w-3.5 h-3.5" />
                          Not Published
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <Clock className="w-3.5 h-3.5" />
                          Pending Admin Verification
                        </span>
                      )}
                    </div>

                    {post.adminNotes && (
                      <div className="p-2 rounded bg-stone-50 border border-stone-200 text-stone-600">
                        <span className="font-semibold text-stone-800">Admin Note:</span>{' '}
                        {post.adminNotes}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Photo Lightbox Preview */}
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
              alt="River condition full-size preview"
              className="max-h-[74vh] w-auto object-contain rounded-lg"
            />
            <div className="text-right">
              <button
                type="button"
                onClick={() => setLightboxImageUrl(null)}
                className="px-3.5 py-1.5 min-h-[36px] text-xs font-medium bg-stone-100 hover:bg-stone-200 rounded-md text-stone-800"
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
