/**
 * Standardized plain-language Bangla SMS template for Nodi Rokkha early warnings.
 * Keeps every alert concise (single UCS-2 SMS segment for common Bangladesh rivers)
 * and swaps only the river name per erosion zone.
 */

const BENGALI_CHAR_REGEX = /[\u0980-\u09FF]/;

const RIVER_NAME_BANGLA_MAP: Record<string, string> = {
  jamuna: 'যমুনা',
  padma: 'পদ্মা',
  meghna: 'মেঘনা',
  teesta: 'তিস্তা',
  tista: 'তিস্তা',
  ganges: 'গঙ্গা',
  ganga: 'গঙ্গা',
  brahmaputra: 'ব্রহ্মপুত্র',
  'old brahmaputra': 'পুরাতন ব্রহ্মপুত্র',
  surma: 'সুরমা',
  kushiyara: 'কুশিয়ারা',
  karnaphuli: 'কর্ণফুলী',
  dharla: 'ধরলা',
  dudhkumar: 'দুধকুমার',
  gorai: 'গড়াই',
  madhumati: 'মধুমতী',
  'arial khan': 'আড়িয়াল খাঁ',
  buriganga: 'বুড়িগঙ্গা',
  shitalakshya: 'শীতলক্ষ্যা',
  turag: 'তুরাগ',
  dhaleshwari: 'ধলেশ্বরী',
  dhaleswari: 'ধলেশ্বরী',
  rupsha: 'রূপসা',
  passur: 'পশুর',
  pasur: 'পশুর',
  kirtonkhola: 'কীর্তনখোলা',
  sangu: 'সাঙ্গু',
  matamuhuri: 'মাতামুহুরী',
  muhuri: 'মুহুরী',
  gumti: 'গোমতী',
  gomti: 'গোমতী',
  khowai: 'খোয়াই',
  manu: 'মনু',
  jamuneswari: 'যমুনেশ্বরী',
  karatoa: 'করতোয়া',
  atrai: 'আত্রাই',
  mahananda: 'মহানন্দা',
  ichamati: 'ইছামতী',
  kumar: 'কুমার',
  bishkhali: 'বিষখালী',
  baleshwar: 'বলেশ্বর',
  titas: 'তিতাস',
  kangsha: 'কংশ',
  someswari: 'সোমেশ্বরী',
  halda: 'হালদা',
  feni: 'ফেনী',
  kopotakkho: 'কপোতাক্ষ',
  bhairab: 'ভৈরব',
  chitra: 'চিত্রা',
  nabaganga: 'নবগঙ্গা',
  bangali: 'বাঙালি',
  ghaghot: 'ঘাঘট',
  korotoa: 'করতোয়া',
  payra: 'পায়রা',
  tentulia: 'তেঁতুলিয়া',
};

function cleanRiverInput(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*(river|basin|reach|channel)$/i, '')
    .replace(/\s*নদী$/u, '')
    .trim();
}

/**
 * Returns the Bangla river name if already Bengali or present in the known
 * Bangladesh river map; otherwise returns null so callers can fall back cleanly.
 */
export function resolveKnownBanglaRiverName(riverName: string): string | null {
  const cleaned = cleanRiverInput(riverName);
  if (!cleaned) return null;
  if (BENGALI_CHAR_REGEX.test(cleaned)) {
    return cleaned;
  }
  const lower = cleaned.toLowerCase();
  if (RIVER_NAME_BANGLA_MAP[lower]) {
    return RIVER_NAME_BANGLA_MAP[lower];
  }
  for (const [key, bnName] of Object.entries(RIVER_NAME_BANGLA_MAP)) {
    if (lower.includes(key)) {
      return bnName;
    }
  }
  return null;
}

/**
 * Builds the exact Bangla SMS warning message for a given river name.
 * Format: জরুরি সতর্কতা! <নদীর নাম> পাড়ে নদীভাঙনের ঝুঁকি। এখনই আশ্রয়কেন্দ্রে যান।
 */
export function buildStandardBanglaSms(
  riverName: string,
  suggestedBanglaRiverName?: string,
): string {
  const known = resolveKnownBanglaRiverName(riverName);
  const suggested =
    suggestedBanglaRiverName && BENGALI_CHAR_REGEX.test(suggestedBanglaRiverName)
      ? cleanRiverInput(suggestedBanglaRiverName)
      : null;
  const fallback = cleanRiverInput(riverName) || 'নদী';
  const finalRiver = known || suggested || fallback;
  return `জরুরি সতর্কতা! ${finalRiver} পাড়ে নদীভাঙনের ঝুঁকি। এখনই আশ্রয়কেন্দ্রে যান।`;
}
