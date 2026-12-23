import { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ImagePlus,
  MapPin,
  MessageSquareWarning,
  PhoneCall,
  Send,
  Trash2,
} from 'lucide-react';
import type { ErosionZone, SituationType, SituationUrgency } from '../types/nodi';
import { uploadSituationImage } from '../services/apiService';
import { submitSituationReport } from '../services/firestoreService';

interface ContactReportSectionProps {
  zones: ErosionZone[];
  emergencyHotline: string;
}

interface PendingImage {
  id: string;
  name: string;
  dataUrl: string;
  sizeKb: number;
}

const SITUATION_TYPES: SituationType[] = [
  'Active Riverbank Collapse',
  'Rising Water / Flood Threat',
  'Embankment Crack / Breach',
  'School / Mosque / Clinic at Risk',
  'Need Boat Evacuation / Relief',
  'Other',
];

const RIVERS = ['Jamuna', 'Padma', 'Meghna', 'Teesta', 'Brahmaputra', 'Surma', 'Kushiyara', 'Other'];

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
          reject(new Error('Image compression unavailable in this browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.82);
        resolve(compressed);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ContactReportSection({ zones, emergencyHotline }: ContactReportSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [reporterName, setReporterName] = useState('');
  const [phoneOrContact, setPhoneOrContact] = useState('');
  const [district, setDistrict] = useState(zones[0]?.district || 'Gaibandha');
  const [upazilaOrUnion, setUpazilaOrUnion] = useState('');
  const [riverName, setRiverName] = useState('Jamuna');
  const [situationType, setSituationType] = useState<SituationType>('Active Riverbank Collapse');
  const [urgency, setUrgency] = useState<SituationUrgency>('urgent');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<PendingImage[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);

    const remainingSlots = 3 - images.length;
    if (remainingSlots <= 0) {
      setError('You can attach up to 3 river situation photos per report.');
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
    setSubmittedRef(null);

    if (reporterName.trim().length < 2 || phoneOrContact.trim().length < 2) {
      setError('Please provide your name and a phone number or contact point.');
      return;
    }
    if (upazilaOrUnion.trim().length < 2) {
      setError('Please enter your union, village, or nearest riverbank landmark.');
      return;
    }
    if (description.trim().length < 10) {
      setError('Please write at least a brief description of your situation and river conditions.');
      return;
    }

    setSubmitting(true);
    try {
      const uploadedUrls: string[] = [];
      for (const img of images) {
        const res = await uploadSituationImage(img.dataUrl);
        uploadedUrls.push(res.url);
      }

      const refId = await submitSituationReport({
        reporterName,
        phoneOrContact,
        district,
        upazilaOrUnion,
        riverName,
        situationType,
        urgency,
        description,
        imageUrls: uploadedUrls,
      });

      setSubmittedRef(refId);
      setReporterName('');
      setPhoneOrContact('');
      setUpazilaOrUnion('');
      setDescription('');
      setImages([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your situation report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contact" className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 border-t border-stone-200">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-start">
        {/* Editorial Left Context */}
        <div className="lg:col-span-5 space-y-5">
          <p className="text-xs font-medium tracking-wide text-stone-500">
            Open Field Contact Desk · No Login or Account Required
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 tracking-tight text-balance">
            Contact us directly about your situation or river conditions
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Anyone along the riverbank—farmers, boatmen, teachers, or witnesses—can send us a direct
            message and attach photos of cracks, rising water, or active erosion without creating an
            account or logging in.
          </p>

          <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <Camera className="w-4 h-4 text-[#0e5a6d] mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-stone-900">Share Photos from the Riverbank</div>
                <p className="text-stone-600 mt-0.5 leading-relaxed">
                  Attach up to 3 photos (JPG, PNG, or WebP) showing bank collapse, embankment
                  cracks, or flooded homes so response teams can verify severity immediately.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#0e5a6d] mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-stone-900">Reviewed by Field Coordinators</div>
                <p className="text-stone-600 mt-0.5 leading-relaxed">
                  Your phone number and report stay private to Nodi Rokkha coordinators who dispatch
                  boats, sandbags, and emergency aid.
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-stone-200 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-stone-600">
                <PhoneCall className="w-3.5 h-3.5 text-[#c23b2b]" />
                24/7 River Emergency Hotline
              </span>
              <span className="font-mono tabular-nums font-semibold text-stone-900">
                {emergencyHotline}
              </span>
            </div>
          </div>
        </div>

        {/* Direct Public Contact & Photo Form */}
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-4 sm:p-6 md:p-8">
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-stone-200 mb-6">
            <div>
              <h3 className="font-display text-xl font-semibold text-stone-900">
                Send Situation &amp; River Report
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Instant submission — works immediately without logging in.
              </p>
            </div>
            <MessageSquareWarning className="w-5 h-5 text-[#0e5a6d] shrink-0" />
          </div>

          {submittedRef ? (
            <div className="py-8 space-y-4 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
              <h4 className="font-display text-xl font-semibold text-stone-900">
                Report Received by Nodi Rokkha
              </h4>
              <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                Thank you for reaching out. Our regional coordinators have received your situation
                details and any attached river photos.
              </p>
              <div className="inline-block px-4 py-2 rounded-lg bg-stone-100 border border-stone-200 font-mono text-xs text-stone-800">
                Reference ID: {submittedRef}
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setSubmittedRef(null)}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] transition-colors"
                >
                  Send Another Situation Update
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Your Name</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                    placeholder="e.g. Md. Rafiqul Islam"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Phone Number or Contact Info
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={phoneOrContact}
                    onChange={(e) => setPhoneOrContact(e.target.value)}
                    placeholder="+88017... or village contact"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm font-mono bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">District</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="e.g. Gaibandha, Kurigram, Sirajganj"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    River Name
                  </label>
                  <select
                    value={riverName}
                    onChange={(e) => setRiverName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  >
                    {RIVERS.map((r) => (
                      <option key={r} value={r}>
                        {r} River
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Upazila, Union, Char Village or Landmark
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={upazilaOrUnion}
                    onChange={(e) => setUpazilaOrUnion(e.target.value)}
                    placeholder="e.g. Fulchhari Upazila, Kamarjani Bazar Ghat"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Situation Category
                  </label>
                  <select
                    value={situationType}
                    onChange={(e) => setSituationType(e.target.value as SituationType)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  >
                    {SITUATION_TYPES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Urgency Level
                  </label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as SituationUrgency)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                  >
                    <option value="emergency">Emergency — Collapse / Immediate Threat</option>
                    <option value="urgent">Urgent — Rapid Water Rise / Cracks</option>
                    <option value="observation">General Update / Aid Inquiry</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Tell Us About Your Situation &amp; River Conditions
                </label>
                <textarea
                  rows={4}
                  required
                  maxLength={2000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe how close the river bank is to homes, schools, or roads, water speed, how many families need help, or what assistance is urgently needed..."
                  className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:border-[#0e5a6d]"
                />
              </div>

              {/* Photo Attachment Box */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-stone-700">
                    Attach River or Situation Photos (Optional · Up to 3 images)
                  </label>
                  <span className="text-[11px] font-mono text-stone-500">{images.length}/3</span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="hidden"
                />

                {images.length < 3 && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-4 px-4 border border-dashed border-stone-300 rounded-lg bg-stone-50 hover:bg-stone-100 transition-colors flex items-center justify-center gap-2 text-xs font-medium text-stone-700"
                  >
                    <ImagePlus className="w-4 h-4 text-[#0e5a6d]" />
                    Select Photo(s) from Phone or Computer (JPG, PNG, WebP)
                  </button>
                )}

                {images.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {images.map((img) => (
                      <div
                        key={img.id}
                        className="relative rounded-lg border border-stone-200 overflow-hidden bg-stone-100"
                      >
                        <img
                          src={img.dataUrl}
                          alt={img.name}
                          className="w-full h-28 object-cover"
                        />
                        <div className="p-2 bg-white flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-stone-700">{img.sizeKb} KB</span>
                          <button
                            type="button"
                            onClick={() =>
                              setImages((prev) => prev.filter((item) => item.id !== img.id))
                            }
                            aria-label="Remove image"
                            className="text-stone-500 hover:text-[#c23b2b]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-[#c23b2b]/8 border border-[#c23b2b]/25 text-xs text-[#8f2418]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] px-5 py-3 text-sm font-medium text-white bg-[#0e5a6d] rounded-lg hover:bg-[#0a4655] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Sending Report & Photos...' : 'Send Report Without Login'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
