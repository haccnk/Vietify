export type RgbTuple = [number, number, number];

/** Default Vietify Red & Gold palette (Vietnam crimson-gold gradient when idle) */
export const DEFAULT_AMBIENT_PALETTE: RgbTuple[] = [
  [250, 190, 24],  // 24K Star Gold accent
  [239, 58, 58],   // Vietnam Crimson Red secondary glow
  [234, 88, 28],   // Warm Vermilion Red-Gold caustic
  [38, 9, 12],     // Deep Ruby-Obsidian base
];

/** Clean Platinum-Silver palette for monochrome, B&W, charcoal, or stark minimalist covers */
export const MONOCHROME_CRYSTAL_PALETTE: RgbTuple[] = [
  [214, 224, 238], // Luminous platinum-silver
  [158, 172, 194], // Cool pewter steel
  [114, 128, 150], // Smoked titanium mid-tone
  [18, 22, 30],    // Deep obsidian base
];

export interface AdaptiveCrystalTheme {
  accentDarkHex: string;
  accentFrostHex: string;
  accentSecondaryDarkHex: string;
  accentSecondaryFrostHex: string;
  accentDarkContrast: string;
  accentFrostContrast: string;
  accentSoftDark: string;
  accentSoftFrost: string;
  accentGlowDark: string;
  accentGlowFrost: string;
  ribbonA: RgbTuple;
  ribbonB: RgbTuple;
  ribbonC: RgbTuple;
  stageBgDark: RgbTuple;
  stageBgDarkEnd: RgbTuple;
  stageBgFrost: RgbTuple;
  stageBgFrostEnd: RgbTuple;
  glassDarkBg: string;
  glassStrongDarkBg: string;
  glassPillDarkBg: string;
  glassPillDarkHover: string;
  glassBorderDark: string;
  sheenDark: string;
  glassFrostBg: string;
  glassStrongFrostBg: string;
  glassPillFrostBg: string;
  glassPillFrostHover: string;
  glassBorderFrost: string;
  sheenFrost: string;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function clampUnit(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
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
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [h * 60, s, l];
}

export function hslToRgb(h: number, s: number, l: number): RgbTuple {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;

  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hue < 60) [rn, gn, bn] = [c, x, 0];
  else if (hue < 120) [rn, gn, bn] = [x, c, 0];
  else if (hue < 180) [rn, gn, bn] = [0, c, x];
  else if (hue < 240) [rn, gn, bn] = [0, x, c];
  else if (hue < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];

  return [
    clampByte((rn + m) * 255),
    clampByte((gn + m) * 255),
    clampByte((bn + m) * 255),
  ];
}

export function rgbToHex([r, g, b]: RgbTuple): string {
  const hex = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function relativeLuminance([r, g, b]: RgbTuple): number {
  const lin = (c: number) => {
    const n = c / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Pick dark ink vs white text over a solid accent CTA pill for WCAG readability */
function pickContrastOnAccent(rgb: RgbTuple): string {
  return relativeLuminance(rgb) > 0.34 ? '#06131F' : '#FFFFFF';
}

function boostVibrancy(r: number, g: number, b: number): RgbTuple {
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToRgb(h, clampUnit(s * 1.15, 0.56, 0.9), clampUnit(l, 0.45, 0.65));
}

function hueDistanceDeg(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function shortestHueMidpoint(a: number, b: number): number {
  const diff = ((b - a + 540) % 360) - 180;
  return (((a + diff * 0.5) % 360) + 360) % 360;
}

/** Avoid shifting warm skin/orange hues [0..52] into muddy olive-green [52..92] */
function pickHarmoniousSecondaryHue(pH: number): number {
  const h = ((pH % 360) + 360) % 360;
  if (h < 52 || h >= 340) return (h - 22 + 360) % 360;
  if (h <= 92) return h >= 72 ? h + 26 : h - 20;
  return (h + 26) % 360;
}

/**
 * Extract 4 dominant harmonious colors from cover artwork via a 36-bin
 * chroma-weighted Hue histogram, detecting monochrome portraits cleanly
 * and preventing pale skin tones or olive shifts from muddying the glass.
 */
export async function extractAmbientPalette(coverUrl?: string): Promise<RgbTuple[]> {
  if (!coverUrl) return DEFAULT_AMBIENT_PALETTE;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = setTimeout(() => resolve(DEFAULT_AMBIENT_PALETTE), 2500);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const size = 32;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(DEFAULT_AMBIENT_PALETTE);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const totalPixels = size * size;
        let chromaticPixels = 0;
        let nonSkinChromaticPixels = 0;

        const binWeight = new Float32Array(36);
        const binSumR = new Float32Array(36);
        const binSumG = new Float32Array(36);
        const binSumB = new Float32Array(36);
        const binCount = new Float32Array(36);

        let fallbackR = 0;
        let fallbackG = 0;
        let fallbackB = 0;
        let fallbackCount = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [h, s, l] = rgbToHsl(r, g, b);
          if (l < 0.08 || l > 0.94) continue;

          fallbackR += r;
          fallbackG += g;
          fallbackB += b;
          fallbackCount++;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const chroma = (max - min) / 255;

          const isChromatic = l <= 0.92 && s >= 0.2 && chroma >= 0.1;
          const isPaleSkinCone = h >= 12 && h <= 42 && s < 0.46 && l >= 0.28 && l <= 0.85;
          if (isChromatic) {
            chromaticPixels++;
            if (!isPaleSkinCone) {
              nonSkinChromaticPixels++;
            }
          }

          if (s < 0.14) continue;

          const bin = Math.min(35, Math.floor(h / 10));
          // Reward balanced mid-luminance saturated colors and down-weight small skin highlights
          const lumBalance = 1 - Math.abs(l - 0.52) * 0.7;
          let weight = (0.25 + chroma) * (0.4 + s) * Math.max(0.25, lumBalance);
          if (h >= 12 && h <= 42 && s < 0.44 && l >= 0.3) {
            weight *= 0.35;
          }

          binWeight[bin] += weight;
          binSumR[bin] += r * weight;
          binSumG[bin] += g * weight;
          binSumB[bin] += b * weight;
          binCount[bin] += weight;
        }

        // Monochrome / Noir / Silver portrait gate -> sleek Obsidian & Platinum Liquid Glass
        if (
          chromaticPixels / totalPixels < 0.13 ||
          (nonSkinChromaticPixels / totalPixels < 0.045 &&
            chromaticPixels / totalPixels < 0.22)
        ) {
          resolve(MONOCHROME_CRYSTAL_PALETTE);
          return;
        }

        let primaryBin = -1;
        let bestWeight = 0;
        for (let b = 0; b < 36; b++) {
          if (binWeight[b] > bestWeight) {
            bestWeight = binWeight[b];
            primaryBin = b;
          }
        }

        if (primaryBin < 0 || bestWeight <= 0) {
          if (fallbackCount > 0) {
            const avgR = fallbackR / fallbackCount;
            const avgG = fallbackG / fallbackCount;
            const avgB = fallbackB / fallbackCount;
            const [h, s] = rgbToHsl(avgR, avgG, avgB);
            const fallbackChroma = (Math.max(avgR, avgG, avgB) - Math.min(avgR, avgG, avgB)) / 255;
            if (s < 0.16 || fallbackChroma < 0.12) {
              resolve(MONOCHROME_CRYSTAL_PALETTE);
              return;
            }
            const h2 = pickHarmoniousSecondaryHue(h);
            const p = hslToRgb(h, 0.68, 0.58);
            const s2 = hslToRgb(h2, 0.62, 0.52);
            const mid = hslToRgb(shortestHueMidpoint(h, h2), 0.55, 0.42);
            const deep = hslToRgb(h, 0.48, 0.18);
            resolve([p, s2, mid, deep]);
            return;
          }
          resolve(MONOCHROME_CRYSTAL_PALETTE);
          return;
        }

        const primaryHueCenter = primaryBin * 10 + 5;
        let secondaryBin = -1;
        let secondWeight = 0;
        for (let b = 0; b < 36; b++) {
          const center = b * 10 + 5;
          if (hueDistanceDeg(center, primaryHueCenter) < 40) continue;
          if (binWeight[b] > secondWeight) {
            secondWeight = binWeight[b];
            secondaryBin = b;
          }
        }

        const pRaw: RgbTuple = [
          binSumR[primaryBin] / binCount[primaryBin],
          binSumG[primaryBin] / binCount[primaryBin],
          binSumB[primaryBin] / binCount[primaryBin],
        ];
        const primary = boostVibrancy(pRaw[0], pRaw[1], pRaw[2]);
        const [pH, pS] = rgbToHsl(primary[0], primary[1], primary[2]);

        const secondary: RgbTuple =
          secondaryBin >= 0 && secondWeight > bestWeight * 0.18
            ? boostVibrancy(
                binSumR[secondaryBin] / binCount[secondaryBin],
                binSumG[secondaryBin] / binCount[secondaryBin],
                binSumB[secondaryBin] / binCount[secondaryBin]
              )
            : hslToRgb(pickHarmoniousSecondaryHue(pH), clampUnit(pS, 0.62, 0.88), 0.6);

        const [sH] = rgbToHsl(secondary[0], secondary[1], secondary[2]);
        const midTone = hslToRgb(
          shortestHueMidpoint(pH, sH),
          clampUnit(pS * 0.88, 0.48, 0.8),
          0.44
        );
        const deepTone = hslToRgb(pH, clampUnit(pS * 0.65, 0.35, 0.68), 0.15);

        resolve([primary, secondary, midTone, deepTone]);
      } catch {
        resolve(DEFAULT_AMBIENT_PALETTE);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      resolve(DEFAULT_AMBIENT_PALETTE);
    };

    img.src = coverUrl;
  });
}

/**
 * Contrast Guard: derives WCAG-legible dark & frost crystal accents, clear
 * refractive Liquid Glass surface tokens, and balanced backdrop ribbons.
 */
export function deriveCrystalThemeFromPalette(palette: RgbTuple[]): AdaptiveCrystalTheme {
  const safePrimary = palette?.[0] ?? DEFAULT_AMBIENT_PALETTE[0];
  const safeSecondary = palette?.[1] ?? DEFAULT_AMBIENT_PALETTE[1];
  const safeTertiary = palette?.[2] ?? DEFAULT_AMBIENT_PALETTE[2];

  const [pH, pS] = rgbToHsl(safePrimary[0], safePrimary[1], safePrimary[2]);
  const [sH, sS] = rgbToHsl(safeSecondary[0], safeSecondary[1], safeSecondary[2]);
  const pChroma =
    (Math.max(safePrimary[0], safePrimary[1], safePrimary[2]) -
      Math.min(safePrimary[0], safePrimary[1], safePrimary[2])) /
    255;

  // Neutral / Monochrome Platinum-Silver Glass when cover art lacks significant chroma
  if (pS < 0.16 || pChroma < 0.12) {
    const ribbonA: RgbTuple = [194, 206, 222];
    const ribbonB: RgbTuple = [148, 163, 184];
    const ribbonC: RgbTuple = [112, 126, 148];
    const stageBgDark: RgbTuple = [8, 10, 14];
    const stageBgDarkEnd: RgbTuple = [5, 7, 10];
    const stageBgFrost: RgbTuple = [240, 244, 249];
    const stageBgFrostEnd: RgbTuple = [230, 236, 244];

    return {
      accentDarkHex: '#E2E8F0',
      accentFrostHex: '#1E293B',
      accentSecondaryDarkHex: '#94A3B8',
      accentSecondaryFrostHex: '#475569',
      accentDarkContrast: '#090C12',
      accentFrostContrast: '#FFFFFF',
      accentSoftDark: 'rgba(226, 232, 240, 0.16)',
      accentSoftFrost: 'rgba(30, 41, 59, 0.12)',
      accentGlowDark: 'rgba(226, 232, 240, 0.28)',
      accentGlowFrost: 'rgba(30, 41, 59, 0.20)',
      ribbonA,
      ribbonB,
      ribbonC,
      stageBgDark,
      stageBgDarkEnd,
      stageBgFrost,
      stageBgFrostEnd,
      glassDarkBg:
        'linear-gradient(145deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.035) 52%, rgba(255, 255, 255, 0.07) 100%)',
      glassStrongDarkBg:
        'linear-gradient(155deg, rgba(20, 23, 30, 0.74) 0%, rgba(10, 12, 17, 0.76) 100%)',
      glassPillDarkBg: 'rgba(255, 255, 255, 0.10)',
      glassPillDarkHover: 'rgba(255, 255, 255, 0.18)',
      glassBorderDark: 'rgba(255, 255, 255, 0.18)',
      sheenDark: 'rgba(255, 255, 255, 0.22)',
      glassFrostBg:
        'linear-gradient(145deg, rgba(255, 255, 255, 0.80) 0%, rgba(240, 244, 249, 0.58) 55%, rgba(255, 255, 255, 0.72) 100%)',
      glassStrongFrostBg:
        'linear-gradient(155deg, rgba(255, 255, 255, 0.90) 0%, rgba(235, 240, 248, 0.82) 100%)',
      glassPillFrostBg: 'rgba(255, 255, 255, 0.76)',
      glassPillFrostHover: 'rgba(255, 255, 255, 0.94)',
      glassBorderFrost: 'rgba(148, 163, 184, 0.34)',
      sheenFrost: 'rgba(255, 255, 255, 0.82)',
    };
  }

  // Luminous crystal accent for Midnight Crystal dark glass
  const accentDarkRgb = hslToRgb(pH, clampUnit(pS, 0.64, 0.92), 0.64);
  const secondaryDarkRgb = hslToRgb(sH, clampUnit(sS, 0.6, 0.88), 0.68);

  // Saturated deep crystal ink for Daylight Frost light glass
  const accentFrostRgb = hslToRgb(pH, clampUnit(pS, 0.68, 0.9), 0.38);
  const secondaryFrostRgb = hslToRgb(sH, clampUnit(sS, 0.64, 0.86), 0.42);

  // Clean atmospheric ribbons aligned with cover hue
  const ribbonA = hslToRgb(pH, clampUnit(pS, 0.62, 0.9), 0.56);
  const ribbonB = hslToRgb(sH, clampUnit(sS, 0.58, 0.86), 0.58);
  const [tH, tS] = rgbToHsl(safeTertiary[0], safeTertiary[1], safeTertiary[2]);
  const ribbonC = hslToRgb(tH, clampUnit(tS, 0.55, 0.84), 0.52);

  // Refined deep stage canvas so colored ribbons refract through CRYSTAL CLEAR Liquid Glass
  const stageBgDark = hslToRgb(pH, clampUnit(pS * 0.28, 0.1, 0.26), 0.055);
  const stageBgDarkEnd = hslToRgb(sH, clampUnit(sS * 0.24, 0.08, 0.22), 0.042);
  const stageBgFrost = hslToRgb(pH, clampUnit(pS * 0.45, 0.24, 0.48), 0.945);
  const stageBgFrostEnd = hslToRgb(sH, clampUnit(sS * 0.4, 0.2, 0.42), 0.915);

  const glassWhisperDark = hslToRgb(pH, clampUnit(pS * 0.34, 0.12, 0.32), 0.4);
  const glassStrongDarkA = hslToRgb(pH, clampUnit(pS * 0.26, 0.08, 0.24), 0.11);
  const sheenDarkRgb = hslToRgb(pH, clampUnit(pS * 0.45, 0.18, 0.45), 0.86);
  const glassBorderFrostRgb = hslToRgb(pH, clampUnit(pS * 0.55, 0.3, 0.55), 0.58);

  return {
    accentDarkHex: rgbToHex(accentDarkRgb),
    accentFrostHex: rgbToHex(accentFrostRgb),
    accentSecondaryDarkHex: rgbToHex(secondaryDarkRgb),
    accentSecondaryFrostHex: rgbToHex(secondaryFrostRgb),
    accentDarkContrast: pickContrastOnAccent(accentDarkRgb),
    accentFrostContrast: '#FFFFFF',
    accentSoftDark: rgbToCss(accentDarkRgb, 0.2),
    accentSoftFrost: rgbToCss(accentFrostRgb, 0.14),
    accentGlowDark: rgbToCss(accentDarkRgb, 0.36),
    accentGlowFrost: rgbToCss(accentFrostRgb, 0.24),
    ribbonA,
    ribbonB,
    ribbonC,
    stageBgDark,
    stageBgDarkEnd,
    stageBgFrost,
    stageBgFrostEnd,
    glassDarkBg: `linear-gradient(145deg, rgba(255, 255, 255, 0.11) 0%, ${rgbToCss(glassWhisperDark, 0.085)} 52%, rgba(255, 255, 255, 0.065) 100%)`,
    glassStrongDarkBg: `linear-gradient(155deg, ${rgbToCss(glassStrongDarkA, 0.72)} 0%, ${rgbToCss(stageBgDark, 0.76)} 100%)`,
    glassPillDarkBg: 'rgba(255, 255, 255, 0.095)',
    glassPillDarkHover: 'rgba(255, 255, 255, 0.175)',
    glassBorderDark: 'rgba(255, 255, 255, 0.16)',
    sheenDark: rgbToCss(sheenDarkRgb, 0.2),
    glassFrostBg: `linear-gradient(145deg, rgba(255, 255, 255, 0.78) 0%, ${rgbToCss(stageBgFrost, 0.56)} 55%, rgba(255, 255, 255, 0.70) 100%)`,
    glassStrongFrostBg: `linear-gradient(155deg, rgba(255, 255, 255, 0.88) 0%, ${rgbToCss(stageBgFrost, 0.80)} 100%)`,
    glassPillFrostBg: 'rgba(255, 255, 255, 0.72)',
    glassPillFrostHover: 'rgba(255, 255, 255, 0.92)',
    glassBorderFrost: rgbToCss(glassBorderFrostRgb, 0.34),
    sheenFrost: 'rgba(255, 255, 255, 0.78)',
  };
}

export async function extractAdaptiveCrystalTheme(
  coverUrl?: string
): Promise<AdaptiveCrystalTheme> {
  const palette = await extractAmbientPalette(coverUrl);
  return deriveCrystalThemeFromPalette(palette);
}

export function rgbToCss(rgb: RgbTuple, alpha = 1): string {
  return `rgba(${clampByte(rgb[0])}, ${clampByte(rgb[1])}, ${clampByte(rgb[2])}, ${alpha})`;
}
