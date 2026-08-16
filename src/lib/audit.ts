/**
 * Deterministic image-change measurements for CoverKind Proof.
 *
 * These functions measure visual differences between two renders. They do not
 * measure skin health, treatment efficacy, attractiveness, or product quality.
 */

export const DEFAULT_PERCEPTUAL_CEILING = 25;

export type MaskWeightMode = "auto" | "max-channel" | "luminance" | "alpha";

export interface LabColor {
  l: number;
  a: number;
  b: number;
}

export interface VisualAuditOptions {
  /** Optional face/skin domain. Without it, every non-concern pixel is outside. */
  analysisMask?: ImageData;
  concernMaskMode?: MaskWeightMode;
  analysisMaskMode?: MaskWeightMode;
  /** Mean Delta E 76 mapped to 100 on the UI index. Defaults to 25. */
  perceptualCeiling?: number;
}

export interface VisualAuditMetrics {
  /** Mean CIE76 Delta E inside the weighted concern mask. */
  concernMeanDeltaE: number;
  /** Mean CIE76 Delta E outside the concern, within the analysis domain. */
  outsideMeanDeltaE: number;
  /** Mean CIE76 Delta E across the complete analysis domain. */
  overallMeanDeltaE: number;
  /** A 0-100 display index derived from concernMeanDeltaE. */
  concernVisualChange: number;
  /** 100 minus the normalized outsideMeanDeltaE display index. */
  outsidePreservation: number;
  /** Share of total weighted Delta E located inside the concern mask. */
  changeFocus: number;
  /** Effective (possibly feathered) pixel counts, useful for quality checks. */
  concernPixelWeight: number;
  outsidePixelWeight: number;
}

export interface CoveragePresetAudit {
  id: string;
  label: string;
  /** Comparable coverage intensity. Zero represents the control/no-product case. */
  coverage: number;
  concernVisualChange: number;
  outsidePreservation: number;
}

export interface RecommendationThresholds {
  minimumConcernChange: number;
  minimumOutsidePreservation: number;
}

export interface CoverageRecommendation<T extends CoveragePresetAudit> {
  status: "recommended" | "no-product-needed" | "no-match";
  preset: T | null;
  nextPreset: T | null;
  incrementalConcernChange: number | null;
  preservationCost: number | null;
  reason: string;
}

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value));

function assertImageData(image: ImageData, name: string): void {
  if (!image || !Number.isInteger(image.width) || !Number.isInteger(image.height)) {
    throw new TypeError(`${name} must be ImageData-like.`);
  }

  if (image.width <= 0 || image.height <= 0) {
    throw new RangeError(`${name} must have positive dimensions.`);
  }

  if (image.data.length !== image.width * image.height * 4) {
    throw new RangeError(`${name}.data does not match its dimensions.`);
  }
}

function assertSameDimensions(reference: ImageData, other: ImageData, name: string): void {
  if (reference.width !== other.width || reference.height !== other.height) {
    throw new RangeError(
      `${name} must be ${reference.width}×${reference.height}; received ${other.width}×${other.height}.`,
    );
  }
}

function resolveAutoMaskMode(mask: ImageData): Exclude<MaskWeightMode, "auto"> | "empty" {
  let hasRgbSignal = false;
  let alphaMinimum = 255;
  let alphaMaximum = 0;

  for (let offset = 0; offset < mask.data.length; offset += 4) {
    hasRgbSignal ||=
      mask.data[offset] > 0 || mask.data[offset + 1] > 0 || mask.data[offset + 2] > 0;
    alphaMinimum = Math.min(alphaMinimum, mask.data[offset + 3]);
    alphaMaximum = Math.max(alphaMaximum, mask.data[offset + 3]);
  }

  if (hasRgbSignal) return "max-channel";

  // Alpha-only masks normally vary between transparent and opaque. A uniformly
  // partially-transparent mask is also meaningful. Uniform opaque black is
  // treated as an empty bitmap rather than as a full-face mask.
  if (alphaMinimum !== alphaMaximum || (alphaMaximum > 0 && alphaMaximum < 255)) {
    return "alpha";
  }

  return "empty";
}

/**
 * Converts a mask image into one 0-1 weight per pixel. `auto` supports common
 * black/white, colored-overlay, feathered-alpha, and transparent PNG masks.
 */
export function createMaskWeights(
  mask: ImageData,
  mode: MaskWeightMode = "auto",
): Float32Array {
  assertImageData(mask, "mask");
  const resolvedMode = mode === "auto" ? resolveAutoMaskMode(mask) : mode;
  const weights = new Float32Array(mask.width * mask.height);

  if (resolvedMode === "empty") return weights;

  for (let pixel = 0; pixel < weights.length; pixel += 1) {
    const offset = pixel * 4;
    const red = mask.data[offset] / 255;
    const green = mask.data[offset + 1] / 255;
    const blue = mask.data[offset + 2] / 255;
    const alpha = mask.data[offset + 3] / 255;

    if (resolvedMode === "alpha") {
      weights[pixel] = alpha;
    } else if (resolvedMode === "luminance") {
      weights[pixel] = (red * 0.2126 + green * 0.7152 + blue * 0.0722) * alpha;
    } else {
      // A max channel preserves the full weight of red/blue colored overlays.
      weights[pixel] = Math.max(red, green, blue) * alpha;
    }
  }

  return weights;
}

/** Returns a single resolved mask weight. Prefer createMaskWeights in loops. */
export function maskWeightAt(
  mask: ImageData,
  pixelIndex: number,
  mode: MaskWeightMode = "auto",
): number {
  if (!Number.isInteger(pixelIndex) || pixelIndex < 0 || pixelIndex >= mask.width * mask.height) {
    throw new RangeError("pixelIndex is outside the mask.");
  }

  return createMaskWeights(mask, mode)[pixelIndex];
}

function srgbChannelToLinear(value: number): number {
  const channel = clamp(value, 0, 255) / 255;
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

function xyzPivot(value: number): number {
  const delta = 6 / 29;
  return value > delta ** 3 ? Math.cbrt(value) : value / (3 * delta ** 2) + 4 / 29;
}

/** Converts 8-bit sRGB to CIE L*a*b* using a D65 reference white. */
export function rgbToLab(red: number, green: number, blue: number): LabColor {
  const r = srgbChannelToLinear(red);
  const g = srgbChannelToLinear(green);
  const b = srgbChannelToLinear(blue);

  // Linear sRGB to XYZ (D65), scaled to the same 0-1 range as the reference white.
  const x = r * 0.4124564 + g * 0.3575761 + b * 0.1804375;
  const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175;
  const z = r * 0.0193339 + g * 0.119192 + b * 0.9503041;

  const fx = xyzPivot(x / 0.95047);
  const fy = xyzPivot(y);
  const fz = xyzPivot(z / 1.08883);

  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

/** CIE76 color difference. Values are perceptual distances, not percentages. */
export function deltaE76(first: LabColor, second: LabColor): number {
  return Math.hypot(first.l - second.l, first.a - second.a, first.b - second.b);
}

function pixelDeltaEAtOffset(
  referenceData: Uint8ClampedArray,
  candidateData: Uint8ClampedArray,
  offset: number,
): number {
  const first = rgbToLab(
    referenceData[offset],
    referenceData[offset + 1],
    referenceData[offset + 2],
  );
  const second = rgbToLab(
    candidateData[offset],
    candidateData[offset + 1],
    candidateData[offset + 2],
  );

  return deltaE76(first, second);
}

/** Calculates CIE76 difference for one pixel in two equally-sized images. */
export function pixelDeltaE76(
  reference: ImageData,
  candidate: ImageData,
  pixelIndex: number,
): number {
  assertImageData(reference, "reference");
  assertImageData(candidate, "candidate");
  assertSameDimensions(reference, candidate, "candidate");

  if (!Number.isInteger(pixelIndex) || pixelIndex < 0 || pixelIndex >= reference.width * reference.height) {
    throw new RangeError("pixelIndex is outside the images.");
  }

  return pixelDeltaEAtOffset(reference.data, candidate.data, pixelIndex * 4);
}

/** Maps a mean Delta E to an explicitly heuristic 0-100 display index. */
export function normalizePerceptualChange(
  meanDeltaE: number,
  perceptualCeiling = DEFAULT_PERCEPTUAL_CEILING,
): number {
  if (!Number.isFinite(perceptualCeiling) || perceptualCeiling <= 0) {
    throw new RangeError("perceptualCeiling must be greater than zero.");
  }

  return clamp((Math.max(0, meanDeltaE) / perceptualCeiling) * 100, 0, 100);
}

/**
 * Measures where a candidate render changed relative to its zero-makeup control.
 * The concern and domain masks are feather-weighted rather than thresholded.
 */
export function calculateVisualAudit(
  control: ImageData,
  candidate: ImageData,
  concernMask: ImageData,
  options: VisualAuditOptions = {},
): VisualAuditMetrics {
  assertImageData(control, "control");
  assertImageData(candidate, "candidate");
  assertImageData(concernMask, "concernMask");
  assertSameDimensions(control, candidate, "candidate");
  assertSameDimensions(control, concernMask, "concernMask");

  if (options.analysisMask) {
    assertImageData(options.analysisMask, "analysisMask");
    assertSameDimensions(control, options.analysisMask, "analysisMask");
  }

  const ceiling = options.perceptualCeiling ?? DEFAULT_PERCEPTUAL_CEILING;
  if (!Number.isFinite(ceiling) || ceiling <= 0) {
    throw new RangeError("perceptualCeiling must be greater than zero.");
  }

  const concernWeights = createMaskWeights(
    concernMask,
    options.concernMaskMode ?? "auto",
  );
  const domainWeights = options.analysisMask
    ? createMaskWeights(options.analysisMask, options.analysisMaskMode ?? "auto")
    : null;

  let concernWeightedDelta = 0;
  let outsideWeightedDelta = 0;
  let concernPixelWeight = 0;
  let outsidePixelWeight = 0;

  for (let pixel = 0; pixel < concernWeights.length; pixel += 1) {
    const domainWeight = domainWeights?.[pixel] ?? 1;
    const concernWeight = clamp(concernWeights[pixel], 0, 1) * domainWeight;
    const outsideWeight = (1 - clamp(concernWeights[pixel], 0, 1)) * domainWeight;

    if (concernWeight === 0 && outsideWeight === 0) continue;

    const difference = pixelDeltaEAtOffset(control.data, candidate.data, pixel * 4);
    concernWeightedDelta += difference * concernWeight;
    outsideWeightedDelta += difference * outsideWeight;
    concernPixelWeight += concernWeight;
    outsidePixelWeight += outsideWeight;
  }

  const concernMeanDeltaE =
    concernPixelWeight > 0 ? concernWeightedDelta / concernPixelWeight : 0;
  const outsideMeanDeltaE =
    outsidePixelWeight > 0 ? outsideWeightedDelta / outsidePixelWeight : 0;
  const domainPixelWeight = concernPixelWeight + outsidePixelWeight;
  const totalWeightedDelta = concernWeightedDelta + outsideWeightedDelta;
  const overallMeanDeltaE = domainPixelWeight > 0 ? totalWeightedDelta / domainPixelWeight : 0;

  return {
    concernMeanDeltaE,
    outsideMeanDeltaE,
    overallMeanDeltaE,
    concernVisualChange: normalizePerceptualChange(concernMeanDeltaE, ceiling),
    outsidePreservation: 100 - normalizePerceptualChange(outsideMeanDeltaE, ceiling),
    changeFocus: totalWeightedDelta > 0 ? (concernWeightedDelta / totalWeightedDelta) * 100 : 0,
    concernPixelWeight,
    outsidePixelWeight,
  };
}

/**
 * Picks the lowest-coverage preset satisfying both user-declared boundaries.
 * Input order is never mutated; ties retain their original order.
 */
export function recommendLowestQualifyingPreset<T extends CoveragePresetAudit>(
  presets: readonly T[],
  thresholds: RecommendationThresholds,
): CoverageRecommendation<T> {
  const minimumConcernChange = clamp(thresholds.minimumConcernChange, 0, 100);
  const minimumOutsidePreservation = clamp(thresholds.minimumOutsidePreservation, 0, 100);
  const ordered = presets
    .map((preset, sourceIndex) => ({ preset, sourceIndex }))
    .filter(({ preset }) =>
      [
        preset.coverage,
        preset.concernVisualChange,
        preset.outsidePreservation,
      ].every(Number.isFinite),
    )
    .sort((first, second) =>
      first.preset.coverage === second.preset.coverage
        ? first.sourceIndex - second.sourceIndex
        : first.preset.coverage - second.preset.coverage,
    );

  const selectedIndex = ordered.findIndex(
    ({ preset }) =>
      preset.concernVisualChange >= minimumConcernChange &&
      preset.outsidePreservation >= minimumOutsidePreservation,
  );

  if (selectedIndex < 0) {
    return {
      status: "no-match",
      preset: null,
      nextPreset: null,
      incrementalConcernChange: null,
      preservationCost: null,
      reason: "No preset met both of your visual-change boundaries.",
    };
  }

  const selected = ordered[selectedIndex].preset;
  const nextPreset = ordered[selectedIndex + 1]?.preset ?? null;
  const isControl = selected.coverage <= 0;

  return {
    status: isControl ? "no-product-needed" : "recommended",
    preset: selected,
    nextPreset,
    incrementalConcernChange: nextPreset
      ? nextPreset.concernVisualChange - selected.concernVisualChange
      : null,
    preservationCost: nextPreset
      ? selected.outsidePreservation - nextPreset.outsidePreservation
      : null,
    reason: isControl
      ? "The control already meets your selected boundaries; no product is required."
      : `${selected.label} is the lowest coverage that meets both selected boundaries.`,
  };
}
