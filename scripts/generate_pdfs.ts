import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'docs');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Brand Palette matching Nodi Rokkha Web Portal
const C = {
  teal: '#0e5a6d',
  tealDark: '#0a4250',
  tealSoft: '#e7f2f5',
  crimson: '#c23b2b',
  crimsonSoft: '#fbeceb',
  emerald: '#047857',
  emeraldSoft: '#e7f6f0',
  amber: '#b45309',
  amberSoft: '#fef4e4',
  ink: '#1c1917',
  muted: '#57534e',
  light: '#78716c',
  border: '#d6d3d1',
  surface: '#f5f4f0',
  white: '#ffffff',
};

const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const M = 44;
const CONTENT_W = PAGE_W - M * 2;
const BOTTOM_LIMIT = PAGE_H - 54;

function createDoc(title: string, subject: string): PDFKit.PDFDocument {
  return new PDFDocument({
    size: 'A4',
    margins: { top: M, bottom: 52, left: M, right: M },
    bufferPages: true,
    info: {
      Title: title,
      Author: 'Nodi Rokkha — Team CloudFire',
      Subject: subject,
      Creator: 'Nodi Rokkha Documentation Generator',
    },
  });
}

function finalizeToFile(doc: PDFKit.PDFDocument, filePath: string, headerTitle: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const pageNum = i - range.start + 1;

      // Temporarily zero top/bottom margins so drawing running headers/footers
      // outside the body area never triggers PDFKit auto-pagination.
      const savedTop = doc.page.margins.top;
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.top = 0;
      doc.page.margins.bottom = 0;

      if (pageNum > 1) {
        // Running header
        doc.save();
        doc.strokeColor(C.border).lineWidth(0.6).moveTo(M, 30).lineTo(PAGE_W - M, 30).stroke();
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.teal).text('NODI ROKKHA', M, 18, { lineBreak: false });
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor(C.light)
          .text(headerTitle, M, 18, { width: CONTENT_W, align: 'right', lineBreak: false });
        doc.restore();
      }

      // Running footer
      doc.save();
      doc.strokeColor(C.border).lineWidth(0.6).moveTo(M, PAGE_H - 36).lineTo(PAGE_W - M, PAGE_H - 36).stroke();
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(C.light)
        .text('Nodi Rokkha (River Guard) · Team CloudFire · Hack for Humanity 2026', M, PAGE_H - 27, {
          lineBreak: false,
        });
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(C.muted)
        .text(`Page ${pageNum} of ${range.count}`, M, PAGE_H - 27, {
          width: CONTENT_W,
          align: 'right',
          lineBreak: false,
        });
      doc.restore();

      doc.page.margins.top = savedTop;
      doc.page.margins.bottom = savedBottom;
    }

    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.end();
  });
}

function ensureSpace(doc: PDFKit.PDFDocument, needed: number): void {
  if (doc.y + needed > BOTTOM_LIMIT) {
    doc.addPage();
    doc.y = 46;
  }
}

function drawCoverBanner(
  doc: PDFKit.PDFDocument,
  badge: string,
  title: string,
  subtitle: string,
  meta: Array<[string, string]>,
): void {
  // Full-width teal hero block
  doc.save();
  doc.roundedRect(M, M, CONTENT_W, 186, 10).fill(C.tealDark);
  // Subtle decorative river accent bar
  doc.roundedRect(M, M, 8, 186, 4).fill(C.crimson);

  // Badge pill
  doc.roundedRect(M + 26, M + 24, 210, 20, 4).fill(C.teal);
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.white).text(badge.toUpperCase(), M + 36, M + 30, {
    lineBreak: false,
  });

  // Title & subtitle
  doc.font('Helvetica-Bold').fontSize(24).fillColor(C.white).text(title, M + 26, M + 58, {
    width: CONTENT_W - 52,
    lineGap: 3,
  });
  doc.font('Helvetica').fontSize(10.5).fillColor('#dbeafe').text(subtitle, M + 26, doc.y + 8, {
    width: CONTENT_W - 52,
    lineGap: 3,
  });

  doc.restore();

  // Meta grid below cover banner
  const gridY = M + 202;
  const colW = (CONTENT_W - 24) / 3;
  meta.forEach(([k, v], idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = M + col * (colW + 12);
    const y = gridY + row * 48;
    doc.roundedRect(x, y, colW, 40, 6).fillAndStroke(C.surface, C.border);
    doc.font('Helvetica-Bold').fontSize(7).fillColor(C.light).text(k.toUpperCase(), x + 10, y + 8, {
      lineBreak: false,
    });
    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.ink).text(v, x + 10, y + 20, {
      width: colW - 20,
      lineBreak: false,
    });
  });

  const rows = Math.ceil(meta.length / 3);
  doc.y = gridY + rows * 48 + 18;
}

function sectionHeader(
  doc: PDFKit.PDFDocument,
  num: string,
  title: string,
  subtitle?: string,
  minBodySpace = 44,
): void {
  ensureSpace(doc, (subtitle ? 56 : 36) + minBodySpace);
  const y = doc.y + 5;
  doc.save();
  doc.roundedRect(M, y, 26, 20, 4).fill(C.teal);
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.white).text(num, M, y + 5, {
    width: 26,
    align: 'center',
    lineBreak: false,
  });
  doc.font('Helvetica-Bold').fontSize(13).fillColor(C.ink).text(title, M + 34, y + 3, {
    width: CONTENT_W - 34,
  });
  doc.strokeColor(C.teal).lineWidth(1).moveTo(M, y + 25).lineTo(PAGE_W - M, y + 25).stroke();
  doc.restore();
  doc.y = y + 32;
  if (subtitle) {
    doc.font('Helvetica').fontSize(8.5).fillColor(C.muted).text(subtitle, M, doc.y, {
      width: CONTENT_W,
      lineGap: 1.8,
    });
    doc.y += 6;
  }
}

function subHeader(doc: PDFKit.PDFDocument, title: string): void {
  ensureSpace(doc, 96);
  doc.font('Helvetica-Bold').fontSize(9.8).fillColor(C.tealDark).text(title, M, doc.y + 3, {
    width: CONTENT_W,
  });
  doc.y += 3;
}

function bodyText(doc: PDFKit.PDFDocument, text: string, opts?: { gap?: number }): void {
  ensureSpace(doc, 22);
  doc.font('Helvetica').fontSize(8.8).fillColor(C.ink).text(text, M, doc.y, {
    width: CONTENT_W,
    lineGap: 2.5,
  });
  doc.y += opts?.gap ?? 6;
}

function bullets(doc: PDFKit.PDFDocument, items: string[], indent = 12): void {
  for (const item of items) {
    const textW = CONTENT_W - indent - 10;
    doc.font('Helvetica').fontSize(8.6);
    const h = doc.heightOfString(item, { width: textW, lineGap: 2 });
    ensureSpace(doc, h + 6);
    const y = doc.y;
    doc.save();
    doc.circle(M + indent - 4, y + 4.5, 2).fill(C.teal);
    doc.restore();
    doc.font('Helvetica').fontSize(8.6).fillColor(C.ink).text(item, M + indent + 4, y, {
      width: textW,
      lineGap: 2,
    });
    doc.y = y + h + 4;
  }
  doc.y += 4;
}

function callout(
  doc: PDFKit.PDFDocument,
  title: string,
  text: string,
  tone: 'teal' | 'crimson' | 'amber' | 'emerald' = 'teal',
): void {
  const bg =
    tone === 'crimson'
      ? C.crimsonSoft
      : tone === 'amber'
        ? C.amberSoft
        : tone === 'emerald'
          ? C.emeraldSoft
          : C.tealSoft;
  const fg =
    tone === 'crimson'
      ? C.crimson
      : tone === 'amber'
        ? C.amber
        : tone === 'emerald'
          ? C.emerald
          : C.tealDark;

  doc.font('Helvetica').fontSize(8.3);
  const textH = doc.heightOfString(text, { width: CONTENT_W - 28, lineGap: 2 });
  const boxH = textH + 28;
  ensureSpace(doc, boxH + 10);

  const y = doc.y + 2;
  doc.save();
  doc.roundedRect(M, y, CONTENT_W, boxH, 6).fill(bg);
  doc.rect(M, y, 4, boxH).fill(fg);
  doc.font('Helvetica-Bold').fontSize(8.4).fillColor(fg).text(title, M + 14, y + 8, {
    width: CONTENT_W - 28,
  });
  doc.font('Helvetica').fontSize(8.3).fillColor(C.ink).text(text, M + 14, y + 20, {
    width: CONTENT_W - 28,
    lineGap: 2,
  });
  doc.restore();
  doc.y = y + boxH + 8;
}

function drawTable(
  doc: PDFKit.PDFDocument,
  headers: string[],
  rows: string[][],
  colWidths: number[],
): void {
  const padX = 6.5;
  const padY = 4.0;
  const fontSize = 7.5;

  const drawHeader = () => {
    ensureSpace(doc, 24);
    const y = doc.y;
    doc.save();
    doc.rect(M, y, CONTENT_W, 19).fill(C.tealDark);
    let x = M;
    headers.forEach((h, i) => {
      doc.font('Helvetica-Bold').fontSize(7.4).fillColor(C.white).text(h, x + padX, y + 5.8, {
        width: colWidths[i] - padX * 2,
        lineBreak: false,
      });
      x += colWidths[i];
    });
    doc.restore();
    doc.y = y + 19;
  };

  drawHeader();

  rows.forEach((row, rIdx) => {
    let maxH = 12;
    row.forEach((cell, i) => {
      doc.font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
      const h = doc.heightOfString(cell, { width: colWidths[i] - padX * 2 - 2, lineGap: 1.4 });
      if (h > maxH) maxH = h;
    });
    const rowH = maxH + padY * 2;

    if (doc.y + rowH > BOTTOM_LIMIT) {
      doc.addPage();
      doc.y = 44;
      drawHeader();
    }

    const y = doc.y;
    doc.save();
    doc.rect(M, y, CONTENT_W, rowH).fill(rIdx % 2 === 1 ? C.surface : C.white);
    doc.strokeColor(C.border).lineWidth(0.4).moveTo(M, y + rowH).lineTo(PAGE_W - M, y + rowH).stroke();

    let x = M;
    row.forEach((cell, i) => {
      doc
        .font(i === 0 ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(fontSize)
        .fillColor(i === 0 ? C.tealDark : C.ink)
        .text(cell, x + padX, y + padY, {
          width: colWidths[i] - padX * 2 - 2,
          lineGap: 1.4,
        });
      x += colWidths[i];
    });
    doc.restore();
    doc.y = y + rowH;
  });

  doc.y += 7;
}

// =========================================================================
// DOCUMENT 1: FUNCTIONAL REQUIREMENTS SPECIFICATION (FRS)
// =========================================================================
async function buildFunctionalRequirementsPdf(): Promise<string> {
  const filePath = path.join(OUT_DIR, 'Nodi_Rokkha_Functional_Requirements.pdf');
  const doc = createDoc(
    'Nodi Rokkha — Functional Requirements Specification (FRS)',
    'Updated Functional Requirements including Custom SMS Gateway, UTF-8 Bangla Alerts, 48h Critical-Site Auto-SMS, and Admin Member Roster',
  );

  drawCoverBanner(
    doc,
    'Functional Requirements Specification',
    'Nodi Rokkha (River Guard)',
    'Complete updated software functional and non-functional requirements for Bangladesh riverbank erosion monitoring, hybrid satellite-ML forecasting, AI-drafted Bangla SMS alerts, custom SMS API gateway delivery, and community relief operations.',
    [
      ['Version', '2.1 (Custom SMS & Auto-Alert)'],
      ['Date', 'December 22, 2026'],
      ['Organization / Team', 'Team CloudFire (Hack for Humanity)'],
      ['Primary River Focus', 'Jamuna, Padma, Meghna, Teesta'],
      ['Database Platform', 'Firebase Firestore + Auth'],
      ['SMS Delivery Channel', 'Custom SMS API Gateway (UTF-8)'],
    ],
  );

  sectionHeader(doc, '01', 'Purpose, Scope & Key Updates in Version 2.1');
  bodyText(
    doc,
    'Nodi Rokkha bridges institutional satellite erosion forecasting (Sentinel-2, CHIRPS, GHSL, and CEGIS 2026 baselines) with last-mile household early warning in rural Bangladesh. Families without smartphones receive plain-language Bangla SMS alerts directly on feature phones, supported by community helper registration, volunteer mobilization, and transparent relief fund tracking.',
  );
  callout(
    doc,
    'What Changed in Version 2.1 (Latest Update)',
    '1. Removed Twilio completely and integrated the custom SMS API gateway (SMS_GATEWAY_URL + X-API-Key).\n' +
      '2. Fixed Bangla character encoding (UTF-8 Buffer + Content-Type: application/json; charset=utf-8) so Bengali text arrives cleanly instead of "????".\n' +
      '3. Added automatic critical-site Bangla SMS with a 48-hour (2-day) repeat rule whenever a corridor remains critical or under safety override.\n' +
      '4. Upgraded the Admin AI Warning & SMS tab to display the full verified member roster (name, phone number, NID, occupation, household size, location, zone match), individual Send SMS buttons, Send All button, and automatic model SMS recipient logs.',
    'emerald',
  );

  sectionHeader(doc, '02', 'User Roles & Actors');
  drawTable(
    doc,
    ['Role / Actor', 'Authentication', 'Core Permissions & Responsibilities'],
    [
      [
        'Public Visitor',
        'None required',
        'Views Erosion Observatory, interactive Leaflet map, approved daily River Condition updates, Relief Fund totals, Community Events, Prevention & Solutions, Our Team page; asks Observatory AI Q&A; submits emergency Field Reports (with photo) and Community Suggestions.',
      ],
      [
        'Verified Portal User / Helper',
        'Firebase Auth (verified email)',
        'Registers own household or multiple neighbors/relatives without internet/email for Bangla SMS alerts; applies as regional volunteer; joins volunteer events; posts daily River Condition updates (pending admin approval); makes relief donations with HMAC-signed receipts; receives in-portal notifications.',
      ],
      [
        'Approved District Volunteer',
        'Firebase Auth + Admin approval',
        'Approved by admin in Volunteer Approvals queue; assists with sandbagging, evacuation drills, relief camps, and registering char families on the portal.',
      ],
      [
        'Administrator / Superadmin',
        'Firebase Auth + Allow-listed admin',
        'Full access to Nodi Rokkha Control Center: AI Warning & SMS (roster, individual & bulk send, auto-SMS history), Model & Earth Engine live sync/CSV upload, NID & Volunteer approvals, River Condition & Suggestion moderation, Field Reports, Erosion Zones CRUD, Site CMS, Donations & Events.',
      ],
      [
        'Automated Server Scheduler',
        'Server-side runtime',
        'Runs periodic Google Earth Engine satellite sync (default every 24h), retrains hybrid erosion model, evaluates critical sites hourly, drafts Bangla SMS via Gemini (with deterministic Bangla fallback), and dispatches via Custom SMS Gateway respecting 48h cooldown and 10 req/min rate limit.',
      ],
    ],
    [118, 108, CONTENT_W - 226],
  );

  sectionHeader(doc, '03', 'Functional Requirements by Module');

  subHeader(doc, 'FR-1 · Public Observatory, Interactive Map & AI Q&A');
  drawTable(
    doc,
    ['ID', 'Requirement', 'Priority'],
    [
      ['FR-1.1', 'Display active riverbank erosion corridors sorted by hybrid risk score (0–100) with severity badges (critical, high, moderate, monitored), hectares at risk, affected families, river name, timeframe, and satellite pass date.', 'Must'],
      ['FR-1.2', 'Render an interactive Leaflet map centered on Bangladesh showing marker coordinates (lat 20–27, lng 88–93) for every active erosion corridor with click-to-inspect details.', 'Must'],
      ['FR-1.3', 'Provide an Observatory AI Q&A panel backed by POST /api/ai/observatory-ask (Gemini gemini-helium) answering visitor questions using live observatory records, rate-limited per IP (12 req / 15 min).', 'Should'],
      ['FR-1.4', 'Display a CMS-controlled emergency alert banner, emergency hotline, mission statement, and fundraising goal dynamically on the public portal.', 'Must'],
    ],
    [54, CONTENT_W - 106, 52],
  );

  subHeader(doc, 'FR-2 · Resident Registration & Helper Batch Onboarding');
  drawTable(
    doc,
    ['ID', 'Requirement', 'Priority'],
    [
      ['FR-2.1', 'Allow authenticated, email-verified users to register themselves or multiple riverside residents who lack smartphones/email in a single batch submission (stored in citizen_registrations).', 'Must'],
      ['FR-2.2', 'Validate Bangladesh phone numbers (^\\+?[0-9\\-\\s]{8,20}$), NID numbers (10–17 digits), occupation, district, union/village, household size (1–50), and target erosion zone ID.', 'Must'],
      ['FR-2.3', 'Record helper attribution (registeredByName, relationshipNote) on every entry and default verificationStatus to "pending" unless entered directly by an admin.', 'Must'],
      ['FR-2.4', 'Notify the registering helper via portal_notifications whenever an admin approves or rejects a resident registration.', 'Must'],
    ],
    [54, CONTENT_W - 106, 52],
  );

  subHeader(doc, 'FR-3 · Hybrid Erosion Model & Google Earth Engine Integration');
  drawTable(
    doc,
    ['ID', 'Requirement', 'Priority'],
    [
      ['FR-3.1', 'Fetch live satellite features via Google Earth Engine REST API v1 using service-account RS256 OAuth2 JWT: Sentinel-2 dry-season MNDWI (Nov–Mar), CHIRPS monsoon rainfall (Jun–Sep), and GHSL population density (2020) across 6 Bangladesh river corridors.', 'Must'],
      ['FR-3.2', 'Support manual CSV upload (up to 6 MB) exported from model/gee_sentinel2_corridors.js as an offline alternative to live Earth Engine sync.', 'Must'],
      ['FR-3.3', 'Train L2-regularized logistic regression (IRLS/Newton-Raphson with StandardScaler) and compute time-split ROC-AUC and PR-AUC validation metrics.', 'Must'],
      ['FR-3.4', 'Compute hybrid risk score using 0.55 × Physical + 0.45 × ML. When Physical >= 80 (severe bank retreat), activate Safety Override: 0.65 × Physical + 0.35 × ML with a minimum floor of 85/100.', 'Must'],
      ['FR-3.5', 'Classify severity: Critical (>= 80), High (>= 65), Moderate (>= 45), Monitored (< 45). Provide single-cell what-if risk scorer and one-click publish to Firestore erosion_zones.', 'Must'],
      ['FR-3.6', 'Run background scheduled Earth Engine sync at MODEL_SYNC_INTERVAL_HOURS (default 24h, range 1–168h) whenever valid GEE credentials are configured.', 'Should'],
    ],
    [54, CONTENT_W - 106, 52],
  );

  subHeader(doc, 'FR-4 · AI Early Warning Drafting (Gemini)');
  drawTable(
    doc,
    ['ID', 'Requirement', 'Priority'],
    [
      ['FR-4.1', 'Generate structured early warnings via POST /api/ai/generate-alert using Gemini (gemini-helium, low thinking level, 45s timeout) returning hybridRiskScore, severity, recommendedAction, banglaSms, englishSummary, and ivrVoiceScriptBangla.', 'Must'],
      ['FR-4.2', 'Tailor Bangla SMS (plain Everyday Bengali script, editable up to 580 chars) to targeted occupations (Farmer, Fisherman, Boatman, Livestock Keeper, Day Laborer) with actionable evacuation steps.', 'Must'],
      ['FR-4.3', 'Provide a deterministic Bangla fallback template for automatic critical-site alerts if Gemini times out or is unreachable so no life-safety alert is dropped.', 'Must'],
    ],
    [54, CONTENT_W - 106, 52],
  );

  subHeader(doc, 'FR-5 · Custom SMS API Gateway (Twilio Removed)');
  drawTable(
    doc,
    ['ID', 'Requirement', 'Priority'],
    [
      ['FR-5.1', 'Route all live SMS dispatches strictly through the configured custom SMS API gateway (SMS_GATEWAY_URL + /api/send) authenticated with X-API-Key header. Zero Twilio dependencies or credentials remain in the codebase.', 'Must'],
      ['FR-5.2', 'Transmit every request with explicit UTF-8 encoding: Content-Type: application/json; charset=utf-8, Accept: application/json, and UTF-8 Buffer body containing { phone_number, message } so Bengali script never degrades into "????".', 'Must'],
      ['FR-5.3', 'Normalize Bangladesh phone numbers to E.164 (+8801XXXXXXXXX) and reject malformed numbers before calling the gateway.', 'Must'],
      ['FR-5.4', 'Pace sequential gateway requests by >= 6,500 ms (~9 req/min) to respect the gateway’s 10 requests/minute limit, retrying HTTP 429 responses up to 2 times with 10s backoff.', 'Must'],
      ['FR-5.5', 'Fall back safely to gateway_preview mode (no external SMS sent) when SMS_GATEWAY_URL or SMS_GATEWAY_KEY is unset.', 'Must'],
      ['FR-5.6', 'Load SMS_GATEWAY_URL and SMS_GATEWAY_KEY from gitignored .env.local (preferred) or host environment secrets; never expose credentials in frontend code, UI, or logs.', 'Must'],
    ],
    [54, CONTENT_W - 106, 52],
  );

  subHeader(doc, 'FR-6 · Automatic Critical-Site Bangla SMS & 48-Hour Repeat Rule');
  drawTable(
    doc,
    ['ID', 'Requirement', 'Priority'],
    [
      ['FR-6.1', 'Trigger automatic Bangla SMS immediately whenever any model run (scheduled GEE sync, manual GEE sync, or CSV upload) flags a corridor as critical (severity === "critical" or safetyOverride === true).', 'Must'],
      ['FR-6.2', 'Match approved residents whose zoneId equals the corridor ID or whose district matches (case-insensitive), deduplicating phone numbers so no household receives duplicate messages.', 'Must'],
      ['FR-6.3', 'Persist per-corridor cooldown state in uploads/auto_sms_state.json (file mode 0600). If a site remains critical and >= 48 hours (configurable via AUTO_SMS_REPEAT_HOURS) have elapsed since lastSentAt, automatically resend a follow-up warning and increment repeatNumber.', 'Must'],
      ['FR-6.4', 'Do not re-send during the active 48-hour cooldown window. Advance cooldown only when at least 1 message is accepted/delivered.', 'Must'],
      ['FR-6.5', 'Automatically clear a corridor’s cooldown entry as soon as its score drops below critical so any future spike alerts immediately.', 'Must'],
      ['FR-6.6', 'Maintain an offline approved resident directory (uploads/auto_sms_directory.json, mode 0600) synced via admin-only POST /api/sms/auto-recipients whenever verified citizens change in the Admin Panel, enabling unattended auto-SMS when the admin is offline.', 'Must'],
      ['FR-6.7', 'Run a lightweight hourly server check on the latest cached model run so overdue 48-hour repeats fire promptly between satellite sync cycles.', 'Should'],
      ['FR-6.8', 'Record per-recipient delivery outcomes (name, phone number, occupation, status, providerSid, error) in the persisted state for admin-only inspection via GET /api/sms/auto-status.', 'Must'],
    ],
    [54, CONTENT_W - 106, 52],
  );

  subHeader(doc, 'FR-7 · Admin AI Warning & SMS Member Roster UI');
  drawTable(
    doc,
    ['ID', 'Requirement', 'Priority'],
    [
      ['FR-7.1', 'Display a full Verified Members & Phone Numbers roster inside AI Warning & SMS showing every approved member’s name, registering helper, full phone number, NID, occupation, household size, district/union, zone match badge (Exact Zone / District Match / Other Zone), and delivery status.', 'Must'],
      ['FR-7.2', 'Provide an individual Send SMS button on every member row to dispatch the drafted Bangla SMS to that single resident, with per-row sending state and live delivery result.', 'Must'],
      ['FR-7.3', 'Provide prominent Send All buttons (in both the preview card and roster header) to broadcast to all currently selected residents, plus a toggle between Matching Zone and All Approved residents.', 'Must'],
      ['FR-7.4', 'Display a Recent Automatic Model SMS Dispatches section (with Refresh button) in both AI Warning & SMS and Model & Earth Engine tabs showing the exact Bangla text sent by the model, alert number, delivered/total count, next 48h repeat timestamp, and full recipient table.', 'Must'],
      ['FR-7.5', 'Log manual SMS dispatches (individual and bulk) to Firestore alert_logs with deliveryMode = "custom_gateway" or "gateway_preview".', 'Must'],
    ],
    [54, CONTENT_W - 106, 52],
  );

  subHeader(doc, 'FR-8 · Community Reporting, River Conditions & Suggestions');
  drawTable(
    doc,
    ['ID', 'Requirement', 'Priority'],
    [
      ['FR-8.1', 'Allow public Contact & Emergency River Situation Reports without login, supporting up to 3 validated photos (JPG/PNG/WebP, max 2 MB each) served securely from /api/contact/images/:filename.', 'Must'],
      ['FR-8.2', 'Allow verified logged-in users to submit Daily River Condition posts (up to 4 photos). Posts enter "pending" moderation and appear publicly only after admin approval.', 'Must'],
      ['FR-8.3', 'Allow public Prevention & Solutions suggestions via validated, honeypot-protected, rate-limited POST /api/suggestions (5 req/hr/IP). Suggestions are insert-only publicly and readable/reviewable strictly by admins.', 'Must'],
    ],
    [54, CONTENT_W - 106, 52],
  );

  subHeader(doc, 'FR-9 · Relief Donations, Impact Milestones, Events & CMS');
  drawTable(
    doc,
    ['ID', 'Requirement', 'Priority'],
    [
      ['FR-9.1', 'Support authenticated relief donation checkout across bKash, Nagad, Card, and Bank with server-side session creation (/api/payments/create-session) and HMAC-SHA256 signed receipt verification (/api/payments/verify).', 'Must'],
      ['FR-9.2', 'Track donation disbursement lifecycle (completed -> allocated -> delivered) and display real-time Impact Milestones logged by admins.', 'Must'],
      ['FR-9.3', 'Support Community Preparedness Events (Sandbagging, Evacuation Drill, Relief Camp, Awareness) with capacity enforcement, volunteer registration, and admin attendance tracking.', 'Must'],
      ['FR-9.4', 'Provide no-code Site CMS editing for portal name, hero copy, mission statement, emergency hotline, priority banner, and donation goal.', 'Must'],
      ['FR-9.5', 'Provide an Our Team page showcasing Team CloudFire developers (Sudipto Mondal, Md.Rafit Neo, Sinthia Bizu) with local portrait assets.', 'Should'],
    ],
    [54, CONTENT_W - 106, 52],
  );

  sectionHeader(doc, '04', 'Non-Functional Requirements (NFR)');
  drawTable(
    doc,
    ['Category', 'Requirement Specification'],
    [
      ['Security & Auth', 'Strict Firebase Auth verification on protected routes (requireAuth + requireAdmin); primary admin allow-list; Firestore default-deny security rules enforcing field whitelists, regex validation, and serverTimestamp().'],
      ['Privacy & PII Isolation', 'Raw citizen phone numbers and NIDs are strictly isolated to the owning helper and verified admins. Server security logs automatically redact token/password/secret/nid/phone/key fields. Local state files under uploads/ use chmod 0600 and are gitignored.'],
      ['Rate Limiting', 'Memory-bounded sliding-window rate limiters: global API (120/min/IP), public AI Q&A (12/15min/IP), admin AI (20/15min), SMS dispatch (10/15min), payments (20/15min), suggestions (5/hr/IP), model sync (10/15min), plus outbound SMS gateway pacing (6.5s delay).'],
      ['Unicode & Localization', 'Full UTF-8 end-to-end handling across Gemini JSON output, React UI (font-bengali), Firestore storage, and custom SMS gateway HTTP payloads (charset=utf-8 Buffer) for clear Bengali readability on feature phones.'],
      ['Resilience & Failover', 'Fallback deterministic Bangla SMS if Gemini fails during critical auto-alerting; offline CSV upload fallback if Earth Engine is unavailable; preview mode fallback if SMS gateway secrets are unset; graceful error boundaries and centralized Express error handler.'],
      ['Headers & Transport', 'Production CSP, X-Content-Type-Options: nosniff, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy, HSTS on HTTPS, explicit CORS origin allow-list, and disabled X-Powered-By header.'],
      ['Responsive UX', 'Mobile-first responsive layout with horizontal scroll tabs on small screens, accessible touch targets (>= 36–44px), clean tabular numeric styling, and zero raw stack-trace exposure.'],
    ],
    [130, CONTENT_W - 130],
  );

  sectionHeader(doc, '05', 'Data Storage & Firestore Collections (13 Collections)');
  drawTable(
    doc,
    ['Collection / File', 'Access Policy', 'Purpose'],
    [
      ['site_config/main', 'Public read · Admin write', 'Global CMS text, hotline, banner, goal, smsGatewayMode (live_custom_gateway | gateway_preview).'],
      ['portal_profiles/{uid}', 'Owner or Admin', 'User account profile, division/district, optional NID, volunteer application status.'],
      ['portal_notifications/{id}', 'Owner read/mark · Admin create', 'In-portal approval/rejection notifications for volunteers and helpers.'],
      ['erosion_zones/{zoneId}', 'Public read · Admin write', 'Active Bangladesh erosion corridors, physical/ML/hybrid scores, override flag, coordinates.'],
      ['citizen_registrations/{id}', 'Owner helper or Admin', 'Resident name, phone, NID, occupation, household size, zone, verification status.'],
      ['donations/{id}', 'Public feed · Donor create · Admin update', 'Verified relief donations with HMAC receiptRef and paymentSignature.'],
      ['impact_milestones/{id}', 'Public read · Admin write', 'Ground-verified disbursement milestones and families assisted.'],
      ['community_events/{id} + /volunteers', 'Public read · Verified join', 'Preparedness events with capacity rules and volunteer attendance subcollection.'],
      ['alert_logs/{id}', 'Public read · Admin create/delete', 'Dispatched SMS advisories with deliveryMode (custom_gateway | gateway_preview).'],
      ['admins/{uid}', 'Superadmin manage', 'Authorized administrator registry.'],
      ['situation_reports/{id}', 'Public create · Admin read/manage', 'Emergency contact reports with up to 3 local photo links.'],
      ['river_conditions/{id}', 'Approved public · Author/Admin all', 'Daily community river updates moderated by admin before publication.'],
      ['community_suggestions/{id}', 'Public insert-only · Admin manage', 'Community prevention ideas submitted without login.'],
      ['uploads/auto_sms_directory.json', 'Server-only (mode 0600)', 'Offline synced copy of approved residents for unattended model auto-SMS.'],
      ['uploads/auto_sms_state.json', 'Server-only (mode 0600)', 'Per-corridor 48h cooldown timestamps, Bangla preview, and recipient delivery records.'],
    ],
    [155, 130, CONTENT_W - 285],
  );

  doc.addPage();
  doc.y = 44;
  sectionHeader(doc, '06', 'Server API Endpoints & Environment Variables');
  drawTable(
    doc,
    ['Endpoint', 'Auth', 'Description'],
    [
      ['GET /api/health', 'Public', 'Reports status, smsGatewayConfigured, autoSmsEnabled, geminiConfigured (no secrets).'],
      ['POST /api/ai/observatory-ask', 'Public (RL)', 'Observatory AI Q&A powered by Gemini gemini-helium.'],
      ['POST /api/ai/generate-alert', 'Admin', 'Drafts Bangla SMS, IVR script, English summary, and hybrid score.'],
      ['POST /api/sms/dispatch', 'Admin', 'Sends Bangla SMS to 1 or more selected verified recipients via custom gateway.'],
      ['POST /api/sms/auto-recipients', 'Admin', 'Syncs approved resident directory to server for offline model auto-SMS.'],
      ['GET /api/sms/auto-status', 'Admin', 'Returns auto-SMS status, 48h cooldown timers, Bangla preview, and recipients.'],
      ['GET /api/model/status', 'Public', 'Non-sensitive Earth Engine sync status and active model metrics.'],
      ['GET /api/model/latest', 'Admin', 'Loads latest cached model run (including scheduled GEE syncs).'],
      ['POST /api/model/sync', 'Admin', 'Triggers live Earth Engine sync, retrains model, evaluates auto-SMS.'],
      ['POST /api/model/run-csv', 'Admin', 'Trains and scores uploaded Earth Engine CSV, evaluates auto-SMS.'],
      ['POST /api/model/score-cell', 'Admin', 'Scores a single what-if cell using active model bundle.'],
      ['POST /api/payments/create-session & /verify', 'Auth User', 'Creates checkout session and returns HMAC-SHA256 signed receipt.'],
      ['POST /api/contact/upload-image', 'Public (RL)', 'Uploads validated contact report photo (max 2 MB).'],
      ['POST /api/river-conditions/upload-image', 'Auth User', 'Uploads validated river condition photo (max 2 MB).'],
      ['POST /api/suggestions', 'Public (RL)', 'Validates, sanitizes, and honeypot-checks community suggestion.'],
    ],
    [195, 72, CONTENT_W - 267],
  );

  doc.y -= 3;
  subHeader(doc, 'Server Environment Variables (Stored Only in .env.local or Settings -> Secrets)');
  drawTable(
    doc,
    ['Variable', 'Required', 'Purpose'],
    [
      ['GEMINI_API_KEY', 'Yes', 'Gemini key for Bangla SMS drafting & Observatory Q&A.'],
      ['SMS_GATEWAY_URL', 'Live SMS', 'Custom SMS gateway base URL (UTF-8 POST to /api/send).'],
      ['SMS_GATEWAY_KEY', 'Live SMS', 'Secret sent via X-API-Key header (never exposed to browser).'],
      ['AUTO_SMS_ENABLED', 'Optional', 'Enable/disable auto critical-site Bangla SMS (default "true").'],
      ['AUTO_SMS_REPEAT_HOURS', 'Optional', 'Hours before repeating alert for critical sites (default "48").'],
      ['GEE_PROJECT_ID / CLIENT_EMAIL / PRIVATE_KEY', 'Live GEE', 'Earth Engine service account (or GEE_SERVICE_ACCOUNT_JSON).'],
      ['MODEL_SYNC_INTERVAL_HOURS', 'Optional', 'Scheduled GEE sync interval in hours (default "24", 1–168).'],
      ['PAYMENT_SIGNING_SECRET', 'Prod', 'HMAC-SHA256 secret signing donation receipts server-side.'],
      ['PRIMARY_ADMIN_EMAIL / ADMIN_EMAILS', 'Optional', 'Allow-list of authorized admin portal accounts.'],
      ['APP_URL / ALLOWED_ORIGINS', 'Optional', 'Public portal origin and CORS allow-list for API security.'],
    ],
    [194, 54, CONTENT_W - 248],
  );

  callout(
    doc,
    'Document Sign-Off & Acceptance Notes',
    'This Version 2.1 specification reflects the live Nodi Rokkha application including full removal of Twilio, UTF-8 Bengali SMS encoding for the custom gateway, automated 48-hour critical-site alerts, and the interactive Admin member roster. No secrets, API keys, phone numbers, or NIDs are included in this document.',
    'teal',
  );

  await finalizeToFile(doc, filePath, 'Functional Requirements Specification (v2.1)');
  return filePath;
}

// =========================================================================
// DOCUMENT 2: HOW THE SYSTEM WORKS — FULL END-TO-END PROCESS GUIDE
// =========================================================================

function drawBox(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  subtitle: string,
  fill: string,
  stroke: string,
  titleColor = C.ink,
  subtitleColor = C.muted,
): void {
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke(fill, stroke);
  doc.font('Helvetica-Bold').fontSize(8.1).fillColor(titleColor).text(title, x + 7, y + 7, {
    width: w - 14,
    align: 'center',
    lineGap: 1,
  });
  if (subtitle) {
    doc.font('Helvetica').fontSize(6.9).fillColor(subtitleColor).text(subtitle, x + 7, y + 21, {
      width: w - 14,
      align: 'center',
      lineGap: 1.2,
    });
  }
  doc.restore();
}

function drawArrow(
  doc: PDFKit.PDFDocument,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color = C.teal,
  label?: string,
): void {
  doc.save();
  doc.strokeColor(color).lineWidth(1.3).moveTo(x1, y1).lineTo(x2, y2).stroke();
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = 5.5;
  doc
    .fillColor(color)
    .moveTo(x2, y2)
    .lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6))
    .lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6))
    .closePath()
    .fill();
  if (label) {
    const isVertical = Math.abs(y2 - y1) > Math.abs(x2 - x1);
    doc.font('Helvetica-Bold').fontSize(6.5);
    const labelW = Math.max(20, doc.widthOfString(label) + 8);
    const labelH = 11;
    const lx = isVertical ? x1 + 6 : (x1 + x2) / 2 - labelW / 2;
    const ly = isVertical ? (y1 + y2) / 2 - labelH / 2 : (y1 + y2) / 2 - labelH - 2;
    doc.roundedRect(lx, ly, labelW, labelH, 3).fill(C.white);
    doc.fillColor(color).text(label, lx, ly + 2.3, {
      width: labelW,
      align: 'center',
      lineBreak: false,
    });
  }
  doc.restore();
}

function drawStepList(
  doc: PDFKit.PDFDocument,
  steps: Array<{ num: string; title: string; detail: string; tone?: 'teal' | 'crimson' | 'emerald' | 'amber' }>,
): void {
  for (const s of steps) {
    const color =
      s.tone === 'crimson'
        ? C.crimson
        : s.tone === 'emerald'
          ? C.emerald
          : s.tone === 'amber'
            ? C.amber
            : C.teal;
    doc.font('Helvetica').fontSize(8.2);
    const detailH = doc.heightOfString(s.detail, { width: CONTENT_W - 48, lineGap: 1.8 });
    const rowH = Math.max(30, detailH + 20);
    ensureSpace(doc, rowH + 6);
    const y = doc.y;

    doc.save();
    doc.roundedRect(M, y, CONTENT_W, rowH, 5).fillAndStroke(C.white, C.border);
    doc.circle(M + 19, y + rowH / 2, 10).fill(color);
    doc.font('Helvetica-Bold').fontSize(8.2).fillColor(C.white).text(s.num, M + 9, y + rowH / 2 - 4, {
      width: 20,
      align: 'center',
      lineBreak: false,
    });
    doc.font('Helvetica-Bold').fontSize(8.8).fillColor(C.ink).text(s.title, M + 36, y + 6, {
      width: CONTENT_W - 48,
      lineBreak: false,
    });
    doc.font('Helvetica').fontSize(8.1).fillColor(C.muted).text(s.detail, M + 36, y + 18, {
      width: CONTENT_W - 48,
      lineGap: 1.8,
    });
    doc.restore();
    doc.y = y + rowH + 5;
  }
  doc.y += 4;
}

async function buildSystemProcessGuidePdf(): Promise<string> {
  const filePath = path.join(OUT_DIR, 'Nodi_Rokkha_System_Process_Guide.pdf');
  const doc = createDoc(
    'Nodi Rokkha — How the System Works (Full End-to-End Process)',
    'Complete architecture, satellite-to-SMS workflows, 48-hour auto-SMS repeat logic, manual dispatch process, and operational guide',
  );

  drawCoverBanner(
    doc,
    'End-to-End System Process Guide',
    'How Nodi Rokkha Works',
    'A complete visual walkthrough from Sentinel-2 satellite imagery and hybrid ML erosion scoring through Gemini Bangla SMS drafting, custom UTF-8 SMS gateway delivery, 48-hour automatic critical alerts, and community relief operations.',
    [
      ['Edition', 'v2.1 — Live Architecture'],
      ['Updated', 'December 22, 2026'],
      ['Team', 'Team CloudFire'],
      ['AI Engine', 'Gemini (gemini-helium)'],
      ['Satellite Data', 'GEE REST v1 (S2 + CHIRPS + GHSL)'],
      ['SMS Transport', 'Custom Gateway (UTF-8, 10/min)'],
    ],
  );

  sectionHeader(doc, '01', 'High-Level System Architecture');
  bodyText(
    doc,
    'Nodi Rokkha runs as a unified full-stack web application on Express + React/Vite. The browser handles public exploration and Firebase-authenticated portals, while the Express backend protects all sensitive integrations (Earth Engine JWT, Gemini API, Custom SMS Gateway API key, HMAC payment signing, and automated background scheduling).',
  );

  // Architecture Diagram
  ensureSpace(doc, 210);
  const archY = doc.y + 4;
  doc.save();
  doc.roundedRect(M, archY, CONTENT_W, 198, 8).fillAndStroke(C.surface, C.border);
  doc.restore();

  // Layer 1: Users / Clients
  drawBox(doc, M + 14, archY + 14, 150, 46, 'Public Visitors', 'Map · AI Q&A · Reports · Events', C.white, C.teal, C.tealDark);
  drawBox(doc, M + 178, archY + 14, 150, 46, 'Helpers & Volunteers', 'Register Residents · River Posts', C.white, C.teal, C.tealDark);
  drawBox(doc, M + 342, archY + 14, 150, 46, 'Admin Control Center', 'SMS Roster · Model · Approvals', C.tealSoft, C.tealDark, C.tealDark);

  // Arrows down to App + Firestore
  drawArrow(doc, M + 89, archY + 60, M + 135, archY + 84, C.teal);
  drawArrow(doc, M + 253, archY + 60, M + 253, archY + 84, C.teal);
  drawArrow(doc, M + 417, archY + 60, M + 370, archY + 84, C.tealDark);

  // Layer 2: Backend Server & Firestore
  drawBox(
    doc,
    M + 14,
    archY + 86,
    296,
    46,
    'Express API & Automation Server (server.ts)',
    'Auth Verify · Rate Limits · Hybrid Model · Auto-SMS Scheduler · Uploads',
    C.tealDark,
    C.tealDark,
    C.white,
    '#dbeafe',
  );

  drawBox(
    doc,
    M + 324,
    archY + 86,
    168,
    46,
    'Firebase Auth & Firestore',
    '13 Collections · Strict Security Rules',
    C.amberSoft,
    C.amber,
    C.amber,
  );

  // Arrows down to External Services
  drawArrow(doc, M + 74, archY + 132, M + 74, archY + 150, C.teal);
  drawArrow(doc, M + 188, archY + 132, M + 188, archY + 150, C.emerald);
  drawArrow(doc, M + 300, archY + 132, M + 300, archY + 150, C.crimson);
  drawArrow(doc, M + 415, archY + 132, M + 415, archY + 150, C.light);

  // Layer 3: External Services & Storage
  drawBox(doc, M + 14, archY + 152, 114, 34, 'Google Earth Engine', 'Sentinel-2 · CHIRPS · GHSL', C.white, C.teal, C.tealDark);
  drawBox(doc, M + 136, archY + 152, 108, 34, 'Gemini AI API', 'Bangla SMS & Q&A', C.emeraldSoft, C.emerald, C.emerald);
  drawBox(doc, M + 252, archY + 152, 122, 34, 'Custom SMS Gateway', 'UTF-8 · X-API-Key · 10/min', C.crimsonSoft, C.crimson, C.crimson);
  drawBox(doc, M + 382, archY + 152, 110, 34, 'Local State (0600)', 'Auto-SMS Dir & Cooldown', C.white, C.border, C.ink);

  doc.y = archY + 210;

  sectionHeader(
    doc,
    '02',
    'Process A — Satellite Data & Hybrid Erosion Model Pipeline',
    'Transforms raw multi-year satellite observations into corridor-level erosion risk scores (0–100) and flags critical zones.',
    140,
  );

  // Horizontal Pipeline Diagram
  ensureSpace(doc, 74);
  const pY = doc.y + 4;
  const bw = 92;
  const gap = 11;
  const pSteps = [
    ['1. Data Source', 'GEE Live Sync or\nCSV Upload', C.tealSoft, C.teal],
    ['2. Feature Grid', 'MNDWI, loss_prev,\nRain, Pop Density', C.white, C.teal],
    ['3. ML Training', 'Logistic Reg + IRLS\nROC / PR Validation', C.white, C.teal],
    ['4. Hybrid Score', '0.55×Phys + 0.45×ML\nOverride >= 85', C.amberSoft, C.amber],
    ['5. Output Zones', 'Firestore Publish &\nAuto-SMS Check', C.crimsonSoft, C.crimson],
  ] as const;
  pSteps.forEach(([t, s, f, st], idx) => {
    const x = M + idx * (bw + gap);
    drawBox(doc, x, pY, bw, 52, t, s, f, st, st === C.teal ? C.tealDark : st);
    if (idx < pSteps.length - 1) {
      drawArrow(doc, x + bw + 1, pY + 26, x + bw + gap - 1, pY + 26, C.teal);
    }
  });
  doc.y = pY + 64;

  drawStepList(doc, [
    {
      num: '1',
      title: 'Satellite Fetch (or CSV Upload)',
      detail:
        'Using RS256 OAuth2 JWT credentials, server/earthEngine.ts queries Google Earth Engine REST API v1 across 6 river corridors (Gaibandha, Sirajganj, Shariatpur, Kurigram, Chandpur, Lalmonirhat) for Sentinel-2 dry-season MNDWI, CHIRPS monsoon rainfall, and GHSL population density. Admins can also upload a CSV exported from model/gee_sentinel2_corridors.js.',
    },
    {
      num: '2',
      title: 'Training & Validation',
      detail:
        'server/erosionModel.ts standardizes features (land_frac, loss_prev, rain_next_monsoon, pop_density) and fits an L2-regularized logistic regression via IRLS/Newton-Raphson. Time-split ROC-AUC and PR-AUC validate predictive quality on recent years.',
    },
    {
      num: '3',
      title: 'Hybrid Risk Formula & Safety Override',
      detail:
        'Standard score = 0.55 × Physical + 0.45 × ML. If severe physical bank retreat is detected (Physical >= 80), Safety Override activates: 0.65 × Physical + 0.35 × ML with a strict minimum floor of 85/100 so dangerous corridors are never under-warned.',
      tone: 'amber',
    },
    {
      num: '4',
      title: 'Severity Classification & Publishing',
      detail:
        'Corridors are labeled Critical (>= 80), High (>= 65), Moderate (>= 45), or Monitored (< 45). Clicking "Publish Updated Zones to Firestore" updates the public Observatory map and table instantly. Immediately after every model run, the server also triggers Process C (Automatic Critical-Site SMS).',
      tone: 'crimson',
    },
  ]);

  sectionHeader(
    doc,
    '03',
    'Process B — Resident Onboarding & NID Verification Flow',
    'Ensures rural families without email or smartphones still receive verified Bangla SMS warnings on basic feature phones.',
  );

  drawStepList(doc, [
    {
      num: '1',
      title: 'Helper or Resident Registers',
      detail:
        'A logged-in, email-verified user submits one or multiple riverside households via the Register page (name, phone number, 10–17 digit NID, occupation, district, union, household size, and target erosion zone). Records save to citizen_registrations with status = "pending".',
    },
    {
      num: '2',
      title: 'Admin Verifies NID & Phone',
      detail:
        'In Control Center -> NID Verification, the admin inspects each pending record and clicks Approve (or Reject with notes). Direct field-officer entries by admins can be added as pre-approved.',
      tone: 'emerald',
    },
    {
      num: '3',
      title: 'In-Portal Notification Sent',
      detail:
        'Approving/rejecting writes a portal_notifications document to alert the helper who submitted the family so they know the household is now protected.',
    },
    {
      num: '4',
      title: 'Automatic Offline Directory Sync',
      detail:
        'Whenever the Admin Panel loads or approved citizens change, it automatically syncs the approved list to POST /api/sms/auto-recipients, saved securely in uploads/auto_sms_directory.json (mode 0600). This allows the server to auto-send Bangla SMS even when no admin is online.',
      tone: 'teal',
    },
  ]);

  sectionHeader(
    doc,
    '04',
    'Process C — Automatic Critical-Site SMS & 48-Hour Repeat Rule',
    'Runs automatically after every scheduled Earth Engine sync, manual sync, CSV upload, and hourly background check.',
    205,
  );

  // Flowchart diagram for Auto-SMS
  ensureSpace(doc, 188);
  const fY = doc.y + 4;
  doc.save();
  doc.roundedRect(M, fY, CONTENT_W, 176, 8).fillAndStroke(C.surface, C.border);
  doc.restore();

  // Top row
  drawBox(doc, M + 14, fY + 14, 130, 42, 'Model Scores Corridors', 'Sync / CSV / Hourly Check', C.white, C.teal, C.tealDark);
  drawArrow(doc, M + 144, fY + 35, M + 174, fY + 35, C.teal);
  drawBox(doc, M + 176, fY + 14, 144, 42, 'Critical or Override?', 'severity=critical OR override', C.amberSoft, C.amber, C.amber);
  drawArrow(doc, M + 320, fY + 35, M + 354, fY + 35, C.emerald, 'NO');
  drawBox(doc, M + 356, fY + 14, 134, 42, 'Clear Cooldown State', 'Next spike alerts instantly', C.emeraldSoft, C.emerald, C.emerald);

  // Down arrow for YES
  drawArrow(doc, M + 248, fY + 56, M + 248, fY + 76, C.crimson, 'YES');

  // Middle row
  drawBox(doc, M + 14, fY + 78, 136, 40, 'Skip (Wait 48h)', 'Cooldown still active', C.white, C.border, C.muted);
  drawArrow(doc, M + 184, fY + 98, M + 152, fY + 98, C.light, '<48h');
  drawBox(doc, M + 186, fY + 78, 128, 40, 'Never Sent or >= 48h?', 'Check uploads/auto_sms_state', C.amberSoft, C.amber, C.amber);
  drawArrow(doc, M + 314, fY + 98, M + 354, fY + 98, C.crimson, 'YES');
  drawBox(doc, M + 356, fY + 78, 134, 40, 'Match Verified Phones', 'zoneId or district (deduped)', C.tealSoft, C.teal, C.tealDark);

  // Down arrow to bottom row
  drawArrow(doc, M + 423, fY + 118, M + 423, fY + 132, C.crimson);

  // Bottom row (right to left visually -> clear numbered flow)
  drawBox(doc, M + 332, fY + 134, 158, 32, '1. Gemini Bangla SMS', 'Fallback template if timeout', C.emeraldSoft, C.emerald, C.emerald);
  drawArrow(doc, M + 332, fY + 150, M + 298, fY + 150, C.crimson);
  drawBox(doc, M + 156, fY + 134, 140, 32, '2. Custom SMS Gateway', 'UTF-8 · X-API-Key · 6.5s pace', C.crimsonSoft, C.crimson, C.crimson);
  drawArrow(doc, M + 156, fY + 150, M + 132, fY + 150, C.teal);
  drawBox(doc, M + 14, fY + 134, 116, 32, '3. Save Receipts', '48h timer + Member list', C.white, C.teal, C.tealDark);

  doc.y = fY + 188;

  callout(
    doc,
    'Guarantees & Safety Behavior',
    '• If a corridor becomes critical for the first time -> Bangla SMS sends IMMEDIATELY.\n' +
      '• If the corridor stays critical for 24 hours -> NO duplicate spam (cooldown active).\n' +
      '• If the corridor stays critical for 48 hours (2 days) -> Follow-up warning sends automatically (Alert #2, #3, ...).\n' +
      '• If zero messages are delivered (e.g. gateway offline), the 48-hour cooldown does NOT advance, so the next hourly check retries.\n' +
      '• If the corridor improves below critical -> Cooldown record is cleared so any future crisis alerts immediately.',
    'crimson',
  );

  sectionHeader(
    doc,
    '05',
    'Process D — Admin Manual Alert, Member Roster & Individual / Bulk SMS',
    'Used inside Admin Control Center -> AI Warning & SMS when admins want to inspect, edit, or send targeted messages manually.',
    90,
  );

  drawStepList(doc, [
    {
      num: '1',
      title: 'Select Corridor & Optional Occupation Filter',
      detail:
        'Choose a riverbank corridor (and optionally filter by Farmer, Fisherman, Boatman, Livestock Keeper, or Day Laborer). The card immediately displays Physical / ML / Hybrid scores and how many verified phones match.',
    },
    {
      num: '2',
      title: 'Draft & Edit Bangla SMS',
      detail:
        'Click "Analyze Risk & Draft Bangla SMS". Gemini produces an editable Bengali SMS (up to 580 chars), a 2-sentence Bangla IVR voice script, an English summary for officials, and a recommended action.',
      tone: 'emerald',
    },
    {
      num: '3',
      title: 'Inspect Verified Members & Phone Numbers',
      detail:
        'Scroll to the "Verified Members & Phone Numbers" roster right below. Every row displays the resident’s name, registering helper, full verified phone number, NID, occupation, household size, district/union, zone match badge (Exact Zone / District Match / Other Zone), and delivery status. Toggle between "Matching Zone" and "All Approved".',
    },
    {
      num: '4',
      title: 'Send Individually OR Send All',
      detail:
        'Click "Send SMS" on any single member row to text just that resident, or click "Send All" to broadcast to everyone in the active selection. All requests pass through the custom UTF-8 SMS gateway paced at ~9 req/min (respecting 10 req/min). Results appear inline on each row and are logged to Firestore alert_logs.',
      tone: 'crimson',
    },
    {
      num: '5',
      title: 'Review Automatic Model SMS History',
      detail:
        'Both the AI Warning & SMS tab and the Model & Earth Engine tab show every automatic critical-site alert sent by the model, including the exact Bangla message, alert repeat number, next eligible 48h repeat time, and the full list of members (name, phone, occupation, status).',
    },
  ]);

  sectionHeader(
    doc,
    '06',
    'Process E — Community Reports, Donations & Relief Operations',
  );
  drawTable(
    doc,
    ['Workflow', 'Step-by-Step Process'],
    [
      [
        'Emergency Situation Reports',
        'Anyone (no login required) submits riverbank collapse/flood reports via Contact with up to 3 compressed photos (JPG/PNG/WebP, max 2 MB). Server validates MIME/bytes and saves under private uploads; admins triage statuses (new -> reviewing -> dispatched -> resolved).',
      ],
      [
        'Daily River Condition Posts',
        'Verified users share daily river level/erosion observations (up to 4 photos). Posts stay "pending" until an admin approves them, after which they appear in the public River Condition feed and trigger an author notification.',
      ],
      [
        'Community Suggestions',
        'Visitors submit prevention ideas on Prevention & Solutions. Requests pass Zod validation, control-char stripping, honeypot spam checks, and 5/hr/IP rate limiting before insert-only storage in Firestore for admin review.',
      ],
      [
        'Relief Donations & Impact',
        'Signed-in donors choose amount, method (bKash, Nagad, Card, Bank), purpose, and district. Server creates a session and returns an HMAC-SHA256 signed receiptRef + paymentSignature. Admins update disbursement status (completed -> allocated -> delivered) and publish ground-verified Impact Milestones.',
      ],
      [
        'Volunteer Preparedness Events',
        'Admins create Sandbagging, Evacuation Drill, Relief Camp, or Awareness events with capacity limits. Verified users register once (atomic batch increments registeredCount); admins track attendance (registered -> checked_in -> completed).',
      ],
    ],
    [136, CONTENT_W - 136],
  );

  sectionHeader(doc, '07', 'Operational Setup, Verification & Troubleshooting', undefined, 80);
  drawTable(
    doc,
    ['Topic / Issue', 'What to Check / Action'],
    [
      [
        'Bangla SMS shows "????"',
        'Fixed in server/sms.ts by sending explicit Content-Type: application/json; charset=utf-8, Accept: application/json, and UTF-8 Buffer body. If a specific phone still shows "????", verify the Android SMS gateway app has Unicode/UCS-2 mode enabled.',
      ],
      [
        'SMS Gateway HTTP 429',
        'Your custom gateway enforces 10 requests/minute. server/sms.ts automatically spaces outbound calls by 6.5s and retries HTTP 429 up to 2 times with a 10s pause.',
      ],
      [
        'Production Deployment Secrets',
        'Keep .env.local for local dev only. For deployed Cloud Run builds, add SMS_GATEWAY_URL, SMS_GATEWAY_KEY, GEMINI_API_KEY, and GEE_* variables under Settings -> Secrets.',
      ],
      [
        'No Auto-SMS Sent When Critical',
        'Confirm (1) SMS_GATEWAY_URL & SMS_GATEWAY_KEY are set, (2) AUTO_SMS_ENABLED is not "false", (3) at least one citizen is approved in NID Verification, and (4) the Admin Panel was opened once so the directory synced to uploads/auto_sms_directory.json.',
      ],
      [
        'Checking the Database',
        'Open Firebase Console -> Firestore Database -> select database ID "ai-studio-f2c5faee-53b1-4b83-8eb0-2c1f2457333d" (project planar-groove-xm2sj) to browse all 13 live collections.',
      ],
      [
        'Quick Health Check',
        'GET /api/health returns { status: "ok", smsGatewayConfigured, autoSmsEnabled, geminiConfigured }. GET /api/model/status returns Earth Engine readiness and active trained model stats.',
      ],
      [
        'API Key Hygiene',
        'Never paste or commit secrets in source files or public/. Rotate SMS_GATEWAY_KEY and GEE service-account keys periodically.',
      ],
    ],
    [142, CONTENT_W - 142],
  );

  callout(
    doc,
    'Development Team — Team CloudFire (Hack for Humanity 2026)',
    'Sudipto Mondal (Full-Stack Lead & Architecture)  ·  Md.Rafit Neo (AI & Satellite Data Engineer)  ·  Sinthia Bizu (Community Research & Bangla Outreach)',
    'teal',
  );

  await finalizeToFile(doc, filePath, 'How the System Works — Full Process Guide (v2.1)');
  return filePath;
}

async function main() {
  const f1 = await buildFunctionalRequirementsPdf();
  const f2 = await buildSystemProcessGuidePdf();
  console.log('GENERATED_PDFS', {
    functionalRequirements: f1,
    frsBytes: fs.statSync(f1).size,
    systemProcessGuide: f2,
    spgBytes: fs.statSync(f2).size,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
