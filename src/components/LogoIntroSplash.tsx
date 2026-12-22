import { useCallback, useEffect, useRef, useState } from 'react';

const INTRO_STORAGE_KEY = 'nodi_rokkha_intro_last_seen_v2';
export const INTRO_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes

const CANVAS_W = 1280;
const CANVAS_H = 820;
const CYCLE_T = 10.4;
const START_U = 8.9;
const HOLD_FRAME = 6.0;
const END_U = 4.95; // steady full lockup for ~1.05s after wordmark finishes revealing
const PLAYBACK_SPEED = 1.15;
const FADE_DURATION_MS = 500;
const REDUCED_MOTION_HOLD_MS = 1100;

const PALETTE = ['#0b4a30', '#3aa535', '#19c3cf'] as const;
const ICON_C = { x: 623, y: 247 };
const ICON_BOTTOM = 466;
const ICON_TOP = 29;
const OFF0 = { x: 640 - ICON_C.x, y: 410 - ICON_C.y };
const GATHER = { x: 70, y: 560 };
const ROW_Y = 560;
const BAND_W = 120;
const CELL_SIZE = 16;
const OUTRO_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-24, -8],
  [0, 6],
  [24, -4],
];

const LOGO_ASSETS = {
  icon: '/assets/logo/nodi_icon.png',
  birds: '/assets/logo/nodi_birds.png',
  text: '/assets/logo/nodi_text.png',
} as const;

type AssetKey = keyof typeof LOGO_ASSETS;

export function shouldShowLogoIntro(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('intro') === '1') return true;
    const raw = window.localStorage.getItem(INTRO_STORAGE_KEY);
    if (!raw) return true;
    const lastSeen = Number(raw);
    if (!Number.isFinite(lastSeen) || lastSeen <= 0) return true;
    const elapsed = Date.now() - lastSeen;
    if (elapsed < 0) return true;
    return elapsed >= INTRO_COOLDOWN_MS;
  } catch {
    return true;
  }
}

export function markLogoIntroSeen(): void {
  try {
    window.localStorage.setItem(INTRO_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors (private browsing, quota exceeded)
  }
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const invLerp = (u: number, a: number, b: number) => clamp((u - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut3 = (t: number) => 1 - Math.pow(1 - t, 3);
const easeIn3 = (t: number) => t * t * t;
const easeIn2 = (t: number) => t * t;
const easeInOut3 = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeOutBack = (t: number) => {
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

function hash(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

interface LogoIntroSplashProps {
  onComplete: () => void;
}

export function LogoIntroSplash({ onComplete }: LogoIntroSplashProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const completedRef = useRef(false);
  const fadeTimerRef = useRef<number | null>(null);
  const reducedTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const [fading, setFading] = useState(false);

  const triggerExit = useCallback(
    (recordSeen = true) => {
      if (completedRef.current) return;
      completedRef.current = true;
      if (recordSeen) {
        markLogoIntroSeen();
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (reducedTimerRef.current !== null) {
        window.clearTimeout(reducedTimerRef.current);
        reducedTimerRef.current = null;
      }
      setFading(true);
      fadeTimerRef.current = window.setTimeout(() => {
        onComplete();
      }, FADE_DURATION_MS);
    },
    [onComplete],
  );

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) {
      document.body.style.overflow = previousOverflow;
      onComplete();
      return;
    }

    const createOffscreen = () => {
      const c = document.createElement('canvas');
      c.width = CANVAS_W;
      c.height = CANVAS_H;
      return c;
    };

    const scratchCanvas = createOffscreen();
    const scratchCtx = scratchCanvas.getContext('2d');
    const glitchCanvas = createOffscreen();
    const glitchCtx = glitchCanvas.getContext('2d');

    if (!scratchCtx || !glitchCtx) {
      document.body.style.overflow = previousOverflow;
      onComplete();
      return;
    }

    const imgs: Partial<Record<AssetKey, HTMLImageElement>> = {};
    let disposed = false;
    let wipeClock = 0;

    const drawDot = (x: number, y: number, r: number, color: string, alpha = 1) => {
      if (r <= 0.3 || alpha <= 0) return;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;
    };

    const drawSpinDots = (u: number) => {
      const p = u >= START_U ? u - START_U : u + (CYCLE_T - START_U);
      const peak = 1.5;
      const end = CYCLE_T - START_U + 1.0;
      let s = p < peak ? easeOut3(p / peak) : 1 - easeIn3((p - peak) / (end - peak));
      if (p > end - 0.15) s *= clamp((end - p) / 0.15);
      const orbitR = 118 * s + 4;
      const dotR = 54 * s;
      const theta = 2 * Math.PI * 1.6 * easeInOutSine(p / end) + 0.6;
      for (let k = 0; k < 3; k++) {
        const angle = theta + (k * 2 * Math.PI) / 3;
        const rr = orbitR * (1 + 0.1 * Math.sin(theta * 2 + k * 2));
        drawDot(
          640 + Math.cos(angle) * rr,
          410 + Math.sin(angle) * rr,
          dotR * (0.9 + 0.1 * Math.sin(k * 2 + theta)),
          PALETTE[k],
        );
      }
    };

    const drawTextWipe = (edge: number, dir: 1 | -1) => {
      const textImg = imgs.text;
      if (!textImg) return;
      ctx.save();
      ctx.beginPath();
      if (dir > 0) {
        ctx.rect(0, 0, clamp(edge - BAND_W, 0, CANVAS_W), CANVAS_H);
      } else {
        ctx.rect(clamp(edge + BAND_W, 0, CANVAS_W), 0, CANVAS_W, CANVAS_H);
      }
      ctx.clip();
      ctx.drawImage(textImg, 0, 0);
      ctx.restore();

      const lo = dir > 0 ? edge - BAND_W : edge;
      const hi = dir > 0 ? edge : edge + BAND_W;
      if (hi < 0 || lo > CANVAS_W) return;

      glitchCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      const tick = Math.floor(wipeClock * 14);
      const c0 = Math.max(0, Math.floor(lo / CELL_SIZE));
      const c1 = Math.min(Math.ceil(CANVAS_W / CELL_SIZE), Math.ceil(hi / CELL_SIZE));

      for (let cx = c0; cx < c1; cx++) {
        const mx = cx * CELL_SIZE + CELL_SIZE / 2;
        const f = dir > 0 ? (edge - mx) / BAND_W : (mx - edge) / BAND_W;
        if (f < 0 || f > 1) continue;
        const keep = 0.1 + 0.9 * f;
        for (let cy = 0; cy < Math.ceil(CANVAS_H / CELL_SIZE); cy++) {
          const r = hash(cx, cy, tick);
          if (r > keep) continue;
          const tint = hash(cx, cy, tick + 99) < 0.62 * (1 - f) + 0.12;
          if (tint) {
            glitchCtx.fillStyle = PALETTE[Math.floor(hash(cx, cy, tick + 7) * 3)];
            glitchCtx.fillRect(cx * CELL_SIZE, cy * CELL_SIZE, CELL_SIZE, CELL_SIZE);
          } else {
            ctx.drawImage(
              textImg,
              cx * CELL_SIZE,
              cy * CELL_SIZE,
              CELL_SIZE,
              CELL_SIZE,
              cx * CELL_SIZE,
              cy * CELL_SIZE,
              CELL_SIZE,
              CELL_SIZE,
            );
          }
        }
      }
      glitchCtx.globalCompositeOperation = 'destination-in';
      glitchCtx.drawImage(textImg, 0, 0);
      glitchCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(glitchCanvas, 0, 0);
    };

    const drawIcon = (u: number) => {
      const iconImg = imgs.icon;
      if (!iconImg) return;
      const slide = 1 - easeOut3(invLerp(u, 1.65, 2.15));
      const ox = OFF0.x * slide;
      const oy = OFF0.y * slide;

      let scale = 1;
      let alpha = 1;
      if (u < 1.5) {
        const t = invLerp(u, 0.95, 1.4);
        scale = lerp(0.35, 1, easeOutBack(t));
        alpha = clamp((u - 0.95) / 0.12);
      }

      const melt = invLerp(u, 6.4, 7.3);
      const fade = 1 - invLerp(u, 7.05, 7.5);
      if (u < 0.95 || alpha <= 0 || fade <= 0) return;

      scratchCtx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      scratchCtx.save();
      scratchCtx.translate(ICON_C.x + ox, ICON_BOTTOM + oy);
      scratchCtx.scale(
        scale * (u > 7 ? lerp(1, 0.7, invLerp(u, 7, 7.5)) : 1),
        scale * (u > 7 ? lerp(1, 0.55, invLerp(u, 7, 7.5)) : 1),
      );
      scratchCtx.translate(-ICON_C.x, -ICON_BOTTOM);
      scratchCtx.drawImage(iconImg, 0, 0);
      scratchCtx.restore();

      if (melt > 0) {
        const yc = lerp(ICON_TOP - 30, ICON_BOTTOM + 10, easeInOut3(melt)) + oy;
        scratchCtx.globalCompositeOperation = 'destination-out';
        scratchCtx.fillStyle = '#000';
        scratchCtx.beginPath();
        scratchCtx.moveTo(0, 0);
        scratchCtx.lineTo(CANVAS_W, 0);
        for (let x = CANVAS_W; x >= 0; x -= 10) {
          scratchCtx.lineTo(
            x,
            yc + 16 * Math.sin(x * 0.035 + melt * 9) + 10 * Math.sin(x * 0.09 - melt * 5),
          );
        }
        scratchCtx.closePath();
        scratchCtx.fill();
        scratchCtx.globalCompositeOperation = 'source-over';
      }

      ctx.globalAlpha = alpha * fade;
      ctx.drawImage(scratchCanvas, 0, 0);
      ctx.globalAlpha = 1;
    };

    const drawBirds = (u: number) => {
      const birdsImg = imgs.birds;
      if (!birdsImg) return;
      const inn = easeOut3(invLerp(u, 2.1, 3.0));
      const out = easeIn3(invLerp(u, 6.1, 6.8));
      const alpha = inn * (1 - out);
      if (alpha <= 0) return;
      const dx = lerp(-90, 0, inn) + out * 180;
      const dy = lerp(60, 0, inn) - out * 140;
      ctx.globalAlpha = alpha;
      ctx.drawImage(birdsImg, dx, dy);
      ctx.globalAlpha = 1;
    };

    const drawOutroDots = (u: number) => {
      const sw0 = 7.75;
      const sw1 = 8.85;
      const melt = invLerp(u, 6.4, 7.3);
      const yc = lerp(ICON_TOP - 30, ICON_BOTTOM + 10, easeInOut3(melt));
      for (let k = 0; k < 3; k++) {
        const ts = 6.5 + 0.24 * k;
        const d = 0.8;
        const t = invLerp(u, ts, ts + d);
        if (u < ts) continue;
        const sx = ICON_C.x + (k - 1) * 110;
        const sy = yc + 10;
        let cxp = lerp(sx, GATHER.x + OUTRO_OFFSETS[k][0], easeInOut3(t));
        let cyp =
          lerp(sy, GATHER.y + OUTRO_OFFSETS[k][1], easeIn2(t)) - Math.sin(Math.PI * t) * 40;
        const r = lerp(0, 30, easeOut3(invLerp(u, ts, ts + 0.2)));
        if (u >= sw0) {
          const s = invLerp(u, sw0, sw1);
          const ex = lerp(-20, CANVAS_W + 120, easeInOutSine(s));
          const ang = u * 7 + k * 2.09;
          cxp = ex + Math.cos(ang) * 26 + OUTRO_OFFSETS[k][0] * 0.2;
          cyp = ROW_Y + Math.sin(ang) * 26 + OUTRO_OFFSETS[k][1] * 0.2;
        }
        drawDot(cxp, cyp, r, PALETTE[k]);
      }
    };

    const renderFrame = (u: number) => {
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      if (u >= START_U || u < 1.1) drawSpinDots(u);
      drawIcon(u);
      drawBirds(u);

      if (u >= 1.8 && u < 3.9) {
        const t = invLerp(u, 1.8, 3.8);
        const edge = lerp(-10, CANVAS_W + BAND_W + 20, easeInOutSine(t) * 0.35 + t * 0.65);
        wipeClock = u;
        drawTextWipe(edge, 1);
      } else if (u >= 3.9 && u < 7.75) {
        if (imgs.text) ctx.drawImage(imgs.text, 0, 0);
      } else if (u >= 7.75 && u < 8.9) {
        const edge = lerp(-20, CANVAS_W + 120, easeInOutSine(invLerp(u, 7.75, 8.85)));
        wipeClock = u;
        drawTextWipe(edge, -1);
      }

      if (u >= 6.4 && u < 8.95) drawOutroDots(u);
    };

    const startPlayback = () => {
      if (disposed) return;
      markLogoIntroSeen();

      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReducedMotion) {
        renderFrame(HOLD_FRAME);
        reducedTimerRef.current = window.setTimeout(() => {
          triggerExit(true);
        }, REDUCED_MOTION_HOLD_MS);
        return;
      }

      const startTime = performance.now();
      const tick = (now: number) => {
        if (disposed || completedRef.current) return;
        const v = START_U + ((now - startTime) / 1000) * PLAYBACK_SPEED;
        const u = v < CYCLE_T ? v : v - CYCLE_T;
        if (v >= CYCLE_T && u >= END_U) {
          renderFrame(HOLD_FRAME);
          triggerExit(true);
          return;
        }
        renderFrame(u);
        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    };

    const assetKeys = Object.keys(LOGO_ASSETS) as AssetKey[];
    let loadedCount = 0;

    for (const key of assetKeys) {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        if (disposed) return;
        imgs[key] = image;
        loadedCount += 1;
        if (loadedCount === assetKeys.length) {
          startPlayback();
        }
      };
      image.onerror = () => {
        if (disposed) return;
        triggerExit(false);
      };
      image.src = LOGO_ASSETS[key];
    }

    return () => {
      disposed = true;
      document.body.style.overflow = previousOverflow;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
      }
      if (reducedTimerRef.current !== null) {
        window.clearTimeout(reducedTimerRef.current);
      }
    };
  }, [onComplete, triggerExit]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nodi Rokkha loading animation"
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-[#fbf9f7] transition-opacity duration-500 ease-out ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        aria-label="Nodi Rokkha logo animation"
        role="img"
        className="w-[min(92vw,960px)] max-h-[82vh] h-auto aspect-[1280/820] block select-none"
      />
      <button
        type="button"
        onClick={() => triggerExit(true)}
        className="fixed bottom-6 right-6 px-3.5 py-1.5 text-xs font-medium tracking-wide text-[#0b4a30]/75 hover:text-[#0b4a30] bg-white/80 hover:bg-white border border-[#0b4a30]/15 hover:border-[#0b4a30]/35 rounded-md backdrop-blur-sm transition-colors cursor-pointer"
      >
        Skip
      </button>
    </div>
  );
}
