import { INSTANT_BN_DICTIONARY } from '../data/bnDictionary';

export type SiteLanguage = 'en' | 'bn';

const LOCAL_CACHE_KEY = 'nodi_bn_cache_v1';
const MAX_LOCAL_CACHE_ENTRIES = 2500;
const BATCH_SIZE = 35;
const FLUSH_DEBOUNCE_MS = 90;
const MAX_CONCURRENT_BATCHES = 3;

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'TEXTAREA',
  'SVG',
  'PATH',
  'CIRCLE',
  'RECT',
  'LINE',
  'POLYLINE',
  'POLYGON',
  'MATH',
  'IFRAME',
]);

const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'] as const;

interface TextRecord {
  original: string;
  translated: string;
}

const textRecords = new WeakMap<Text, TextRecord>();
const attrRecords = new WeakMap<Element, Partial<Record<(typeof TRANSLATABLE_ATTRS)[number], TextRecord>>>();

const memoryCache = new Map<string, string>();
let cacheLoaded = false;
let cacheSaveTimer: number | null = null;

let activeLang: SiteLanguage = 'en';
let observer: MutationObserver | null = null;
let isApplying = false;
let originalDocTitle: string | null = null;
let lastTranslatedDocTitle: string | null = null;

const pendingQueue = new Set<string>();
const inFlightTexts = new Set<string>();
let activeRequests = 0;
let queueTimer: number | null = null;
let statusListener: ((isTranslating: boolean) => void) | null = null;

// Track text nodes & elements currently waiting for a specific key so we update them as soon as the batch finishes
const waitingNodesByKey = new Map<string, Set<Text>>();
const waitingAttrsByKey = new Map<string, Set<{ el: Element; attr: (typeof TRANSLATABLE_ATTRS)[number] }>>();

function loadLocalCache(): void {
  if (cacheLoaded) return;
  cacheLoaded = true;
  for (const [k, v] of Object.entries(INSTANT_BN_DICTIONARY)) {
    memoryCache.set(k, v);
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof k === 'string' && typeof v === 'string' && v.trim() && !memoryCache.has(k)) {
          memoryCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

function scheduleSaveLocalCache(): void {
  if (cacheSaveTimer !== null) return;
  cacheSaveTimer = window.setTimeout(() => {
    cacheSaveTimer = null;
    try {
      const obj: Record<string, string> = {};
      const entries = Array.from(memoryCache.entries()).filter(
        ([k]) => !(k in INSTANT_BN_DICTIONARY),
      );
      for (const [k, v] of entries.slice(-MAX_LOCAL_CACHE_ENTRIES)) {
        obj[k] = v;
      }
      window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(obj));
    } catch {
      // Ignore quota errors
    }
  }, 1200);
}

function notifyStatus(): void {
  if (statusListener) {
    statusListener(activeRequests > 0 || pendingQueue.size > 0);
  }
}

function shouldSkipElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.hasAttribute('data-no-translate')) return true;
    if (cur.getAttribute('translate') === 'no') return true;
    if ((cur as HTMLElement).isContentEditable) return true;
    cur = cur.parentElement;
  }
  return false;
}

function shouldTranslateText(trimmed: string): boolean {
  if (!trimmed || trimmed.length > 1100) return false;
  // Must contain at least one Latin letter
  if (!/[A-Za-z]/.test(trimmed)) return false;
  // Skip pure URLs, emails, phone numbers, hex hashes, or bare codes
  if (/^https?:\/\/\S+$/i.test(trimmed)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;
  if (/^\+?[0-9\s\-()./:]+$/.test(trimmed)) return false;
  if (/^[A-Z0-9_-]{14,}$/.test(trimmed)) return false;
  // Skip if text is already predominantly Bengali
  const bnCount = (trimmed.match(/[\u0980-\u09FF]/g) || []).length;
  const enCount = (trimmed.match(/[A-Za-z]/g) || []).length;
  if (bnCount > 0 && bnCount >= enCount) return false;
  return true;
}

function splitWhitespace(raw: string): { lead: string; core: string; trail: string } {
  const lead = raw.match(/^\s*/)?.[0] ?? '';
  const trail = raw.match(/\s*$/)?.[0] ?? '';
  const core = raw.slice(lead.length, raw.length - trail.length);
  return { lead, core, trail };
}

function registerWaitingNode(key: string, node: Text): void {
  let set = waitingNodesByKey.get(key);
  if (!set) {
    set = new Set();
    waitingNodesByKey.set(key, set);
  }
  set.add(node);
}

function registerWaitingAttr(
  key: string,
  el: Element,
  attr: (typeof TRANSLATABLE_ATTRS)[number],
): void {
  let set = waitingAttrsByKey.get(key);
  if (!set) {
    set = new Set();
    waitingAttrsByKey.set(key, set);
  }
  set.add({ el, attr });
}

function applyTranslationToNode(node: Text, core: string, translatedCore: string): void {
  const current = node.nodeValue ?? '';
  const { lead, core: curCore, trail } = splitWhitespace(current);
  // Only replace if the node still holds the original English text
  if (curCore !== core) return;
  const nextVal = `${lead}${translatedCore}${trail}`;
  isApplying = true;
  try {
    node.nodeValue = nextVal;
    textRecords.set(node, { original: current, translated: nextVal });
  } finally {
    isApplying = false;
  }
}

function applyTranslationToAttr(
  el: Element,
  attr: (typeof TRANSLATABLE_ATTRS)[number],
  core: string,
  translatedCore: string,
): void {
  const current = el.getAttribute(attr);
  if (current === null) return;
  const { lead, core: curCore, trail } = splitWhitespace(current);
  if (curCore !== core) return;
  const nextVal = `${lead}${translatedCore}${trail}`;
  isApplying = true;
  try {
    el.setAttribute(attr, nextVal);
    const map = attrRecords.get(el) ?? {};
    map[attr] = { original: current, translated: nextVal };
    attrRecords.set(el, map);
  } finally {
    isApplying = false;
  }
}

function processTextNode(node: Text): void {
  if (activeLang !== 'bn') return;
  if (shouldSkipElement(node.parentElement)) return;
  const raw = node.nodeValue;
  if (!raw) return;

  const existing = textRecords.get(node);
  if (existing && raw === existing.translated) return;

  const { core } = splitWhitespace(raw);
  if (!shouldTranslateText(core)) return;

  const cached = memoryCache.get(core);
  if (cached) {
    applyTranslationToNode(node, core, cached);
    return;
  }

  registerWaitingNode(core, node);
  if (!inFlightTexts.has(core)) {
    pendingQueue.add(core);
    scheduleQueueFlush();
  }
}

function processElementAttrs(el: Element): void {
  if (activeLang !== 'bn') return;
  if (shouldSkipElement(el)) return;

  const existingMap = attrRecords.get(el);
  for (const attr of TRANSLATABLE_ATTRS) {
    const raw = el.getAttribute(attr);
    if (!raw) continue;
    if (existingMap?.[attr] && raw === existingMap[attr]?.translated) continue;

    const { core } = splitWhitespace(raw);
    if (!shouldTranslateText(core)) continue;

    const cached = memoryCache.get(core);
    if (cached) {
      applyTranslationToAttr(el, attr, core, cached);
      continue;
    }

    registerWaitingAttr(core, el, attr);
    if (!inFlightTexts.has(core)) {
      pendingQueue.add(core);
      scheduleQueueFlush();
    }
  }
}

function processSubtree(root: Node): void {
  if (activeLang !== 'bn') return;
  if (root.nodeType === Node.TEXT_NODE) {
    processTextNode(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) {
    return;
  }
  if (root.nodeType === Node.ELEMENT_NODE) {
    if (shouldSkipElement(root as Element)) return;
    processElementAttrs(root as Element);
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let node: Node | null = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) {
      processTextNode(node as Text);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      processElementAttrs(node as Element);
    }
    node = walker.nextNode();
  }
}

function processDocumentTitle(): void {
  if (activeLang !== 'bn') return;
  const current = document.title;
  if (!current || current === lastTranslatedDocTitle) return;
  originalDocTitle = current;
  const { core } = splitWhitespace(current);
  if (!shouldTranslateText(core)) return;
  const cached = memoryCache.get(core);
  if (cached) {
    document.title = cached;
    lastTranslatedDocTitle = cached;
    return;
  }
  pendingQueue.add(core);
  scheduleQueueFlush();
}

function scheduleQueueFlush(): void {
  notifyStatus();
  if (queueTimer !== null) return;
  queueTimer = window.setTimeout(() => {
    queueTimer = null;
    void flushQueue();
  }, FLUSH_DEBOUNCE_MS);
}

async function flushQueue(): Promise<void> {
  if (activeLang !== 'bn') {
    pendingQueue.clear();
    notifyStatus();
    return;
  }

  while (activeRequests < MAX_CONCURRENT_BATCHES && pendingQueue.size > 0) {
    const batch: string[] = [];
    for (const item of pendingQueue) {
      batch.push(item);
      pendingQueue.delete(item);
      inFlightTexts.add(item);
      if (batch.length >= BATCH_SIZE) break;
    }

    activeRequests += 1;
    notifyStatus();

    void (async () => {
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts: batch }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { translations?: Record<string, string> };
        const map = data.translations || {};
        let added = 0;

        for (const [src, bn] of Object.entries(map)) {
          if (!src || !bn) continue;
          memoryCache.set(src, bn);
          added += 1;

          if (activeLang === 'bn') {
            const nodes = waitingNodesByKey.get(src);
            if (nodes) {
              for (const textNode of nodes) {
                if (textNode.isConnected) {
                  applyTranslationToNode(textNode, src, bn);
                }
              }
              waitingNodesByKey.delete(src);
            }

            const attrs = waitingAttrsByKey.get(src);
            if (attrs) {
              for (const { el, attr } of attrs) {
                if (el.isConnected) {
                  applyTranslationToAttr(el, attr, src, bn);
                }
              }
              waitingAttrsByKey.delete(src);
            }

            if (originalDocTitle && originalDocTitle.trim() === src) {
              document.title = bn;
              lastTranslatedDocTitle = bn;
            }
          }
        }

        if (added > 0) {
          scheduleSaveLocalCache();
        }
      } catch {
        // Network error — keep original English text gracefully
      } finally {
        for (const item of batch) {
          inFlightTexts.delete(item);
          waitingNodesByKey.delete(item);
          waitingAttrsByKey.delete(item);
        }
        activeRequests = Math.max(0, activeRequests - 1);
        notifyStatus();
        if (pendingQueue.size > 0 && activeLang === 'bn') {
          void flushQueue();
        }
      }
    })();
  }
}

function restoreEnglish(root: Node): void {
  isApplying = true;
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node: Node | null = walker.nextNode();
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const textNode = node as Text;
        const rec = textRecords.get(textNode);
        if (rec && textNode.nodeValue === rec.translated) {
          textNode.nodeValue = rec.original;
        }
        if (rec) {
          textRecords.delete(textNode);
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        const map = attrRecords.get(el);
        if (map) {
          for (const attr of TRANSLATABLE_ATTRS) {
            const rec = map[attr];
            if (rec && el.getAttribute(attr) === rec.translated) {
              el.setAttribute(attr, rec.original);
            }
          }
          attrRecords.delete(el);
        }
      }
      node = walker.nextNode();
    }

    if (originalDocTitle && document.title === lastTranslatedDocTitle) {
      document.title = originalDocTitle;
    }
    lastTranslatedDocTitle = null;
  } finally {
    isApplying = false;
  }
}

function startObserver(): void {
  if (observer) return;
  observer = new MutationObserver((mutations) => {
    if (isApplying || activeLang !== 'bn') return;
    for (const m of mutations) {
      if (m.type === 'characterData') {
        processTextNode(m.target as Text);
      } else if (m.type === 'attributes' && m.target.nodeType === Node.ELEMENT_NODE) {
        processElementAttrs(m.target as Element);
      } else if (m.type === 'childList') {
        for (const added of m.addedNodes) {
          processSubtree(added);
        }
      }
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...TRANSLATABLE_ATTRS],
  });
}

function stopObserver(): void {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
}

export function setTranslationStatusListener(fn: ((isTranslating: boolean) => void) | null): void {
  statusListener = fn;
}

export function applySiteLanguage(lang: SiteLanguage): void {
  loadLocalCache();
  activeLang = lang;

  document.documentElement.lang = lang;
  document.documentElement.classList.toggle('lang-bn', lang === 'bn');

  if (lang === 'en') {
    stopObserver();
    pendingQueue.clear();
    waitingNodesByKey.clear();
    waitingAttrsByKey.clear();
    if (queueTimer !== null) {
      window.clearTimeout(queueTimer);
      queueTimer = null;
    }
    restoreEnglish(document.body);
    notifyStatus();
    return;
  }

  // Activate Bangla mode across entire visible page & watch dynamic updates
  processDocumentTitle();
  processSubtree(document.body);
  startObserver();
  notifyStatus();
}
