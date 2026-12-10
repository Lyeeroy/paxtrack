export type RgbTuple = readonly [number, number, number];

export interface PosterPalette {
  primary: RgbTuple;
  secondary: RgbTuple;
}

const paletteCache = new Map<string, PosterPalette | null>();
const inFlight = new Map<string, Promise<PosterPalette | null>>();

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): RgbTuple {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

function normalizeForDarkHeader(rgb: RgbTuple, minL = 0.23, maxL = 0.32): RgbTuple {
  const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  if (s <= 0.08) {
    return hslToRgb(h, s, Math.min(0.26, Math.max(0.18, l * 0.6)));
  }
  const nextS = Math.min(0.8, Math.max(s, 0.42));
  const nextL = Math.min(maxL, Math.max(minL, l * 0.8));
  return hslToRgb(h, nextS, nextL);
}

type Bucket = {
  sumR: number;
  sumG: number;
  sumB: number;
  count: number;
  score: number;
};

function extractFromImage(img: HTMLImageElement): PosterPalette | null {
  const w = 24;
  const h = 36;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const buckets = new Map<number, Bucket>();

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const sat = max === 0 ? 0 : (max - min) / max;

    const weight =
      lum < 0.06 || lum > 0.94
        ? 0.08
        : (0.25 + sat * 2.2) * (1 - Math.abs(lum - 0.48) * 0.7);

    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const existing = buckets.get(key);
    if (existing) {
      existing.sumR += r;
      existing.sumG += g;
      existing.sumB += b;
      existing.count += 1;
      existing.score += weight;
    } else {
      buckets.set(key, { sumR: r, sumG: g, sumB: b, count: 1, score: weight });
    }
  }

  if (buckets.size === 0) return null;
  const sorted = Array.from(buckets.values()).sort((a, b) => b.score - a.score);
  const best = sorted[0];
  const rawPrimary: RgbTuple = [
    Math.round(best.sumR / best.count),
    Math.round(best.sumG / best.count),
    Math.round(best.sumB / best.count),
  ];

  let rawSecondary: RgbTuple | null = null;
  for (let i = 1; i < sorted.length; i++) {
    const cand = sorted[i];
    if (cand.score < best.score * 0.12) break;
    const r2 = Math.round(cand.sumR / cand.count);
    const g2 = Math.round(cand.sumG / cand.count);
    const b2 = Math.round(cand.sumB / cand.count);
    const dist = Math.hypot(r2 - rawPrimary[0], g2 - rawPrimary[1], b2 - rawPrimary[2]);
    if (dist >= 65) {
      rawSecondary = [r2, g2, b2];
      break;
    }
  }

  const primary = normalizeForDarkHeader(rawPrimary, 0.25, 0.36);
  let secondary: RgbTuple;
  if (rawSecondary) {
    secondary = normalizeForDarkHeader(rawSecondary, 0.23, 0.34);
  } else {
    const [ph, ps, pl] = rgbToHsl(primary[0], primary[1], primary[2]);
    secondary = hslToRgb(ph + 24, ps, Math.max(0.2, pl - 0.04));
  }

  return { primary, secondary };
}

export function cachedPosterPalette(path: string | null): PosterPalette | null | undefined {
  if (!path) return null;
  return paletteCache.get(path);
}

export function loadPosterPalette(path: string | null): Promise<PosterPalette | null> {
  if (!path) return Promise.resolve(null);
  if (paletteCache.has(path)) return Promise.resolve(paletteCache.get(path) ?? null);
  const running = inFlight.get(path);
  if (running) return running;

  const task = new Promise<PosterPalette | null>((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      try {
        const palette = extractFromImage(img);
        paletteCache.set(path, palette);
        resolve(palette);
      } catch {
        paletteCache.set(path, null);
        resolve(null);
      } finally {
        inFlight.delete(path);
      }
    };
    img.onerror = () => {
      inFlight.delete(path);
      resolve(null);
    };
    img.src = `/api/tmdb/poster?path=${encodeURIComponent(path)}`;
  });

  inFlight.set(path, task);
  return task;
}
