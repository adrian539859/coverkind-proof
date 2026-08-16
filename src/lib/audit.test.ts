import { describe, expect, it } from "vitest";

import {
  calculateVisualAudit,
  createMaskWeights,
  deltaE76,
  normalizePerceptualChange,
  recommendLowestQualifyingPreset,
  rgbToLab,
} from "./audit";

function image(width: number, ...pixels: [number, number, number, number][]): ImageData {
  if (pixels.length % width !== 0) throw new Error("Pixel count must fit the width.");

  return {
    width,
    height: pixels.length / width,
    data: new Uint8ClampedArray(pixels.flat()),
    colorSpace: "srgb",
  } as ImageData;
}

describe("CIE76 perceptual difference", () => {
  it("converts standard sRGB colors to expected Lab values", () => {
    expect(rgbToLab(255, 255, 255)).toEqual(
      expect.objectContaining({
        l: expect.closeTo(100, 5),
        a: expect.closeTo(0, 3),
        b: expect.closeTo(0, 3),
      }),
    );

    const red = rgbToLab(255, 0, 0);
    expect(red.l).toBeCloseTo(53.24, 1);
    expect(red.a).toBeCloseTo(80.09, 1);
    expect(red.b).toBeCloseTo(67.2, 1);
  });

  it("is symmetric and zero for identical colors", () => {
    const first = rgbToLab(18, 110, 184);
    const second = rgbToLab(220, 91, 72);

    expect(deltaE76(first, first)).toBe(0);
    expect(deltaE76(first, second)).toBeCloseTo(deltaE76(second, first), 12);
  });

  it("normalizes and caps only the UI display index", () => {
    expect(normalizePerceptualChange(0, 20)).toBe(0);
    expect(normalizePerceptualChange(5, 20)).toBe(25);
    expect(normalizePerceptualChange(30, 20)).toBe(100);
    expect(() => normalizePerceptualChange(4, 0)).toThrow(RangeError);
  });
});

describe("mask weighting", () => {
  it("weights colored and feathered mask pixels without penalizing hue", () => {
    const mask = image(3, [0, 0, 0, 255], [255, 0, 0, 128], [128, 128, 128, 255]);
    const weights = createMaskWeights(mask);

    expect([...weights]).toEqual([
      0,
      expect.closeTo(128 / 255, 5),
      expect.closeTo(128 / 255, 5),
    ]);
  });

  it("detects alpha-only masks", () => {
    const mask = image(2, [0, 0, 0, 0], [0, 0, 0, 128]);
    const weights = createMaskWeights(mask);

    expect(weights[0]).toBe(0);
    expect(weights[1]).toBeCloseTo(128 / 255, 5);
  });

  it("treats a uniformly opaque black bitmap as an empty auto mask", () => {
    const mask = image(2, [0, 0, 0, 255], [0, 0, 0, 255]);
    expect([...createMaskWeights(mask)]).toEqual([0, 0]);
    expect([...createMaskWeights(mask, "alpha")]).toEqual([1, 1]);
  });
});

describe("visual audit", () => {
  it("separates concern change from outside preservation", () => {
    const control = image(2, [0, 0, 0, 255], [0, 0, 0, 255]);
    const candidate = image(2, [255, 255, 255, 255], [0, 0, 0, 255]);
    const concern = image(2, [255, 255, 255, 255], [0, 0, 0, 255]);

    const audit = calculateVisualAudit(control, candidate, concern);

    expect(audit.concernMeanDeltaE).toBeCloseTo(100, 5);
    expect(audit.outsideMeanDeltaE).toBe(0);
    expect(audit.concernVisualChange).toBe(100);
    expect(audit.outsidePreservation).toBe(100);
    expect(audit.changeFocus).toBe(100);
    expect(audit.concernPixelWeight).toBe(1);
    expect(audit.outsidePixelWeight).toBe(1);
  });

  it("reports the share of measured change inside the concern", () => {
    const control = image(2, [0, 0, 0, 255], [0, 0, 0, 255]);
    const candidate = image(2, [255, 255, 255, 255], [255, 255, 255, 255]);
    const concern = image(2, [255, 255, 255, 255], [0, 0, 0, 255]);

    const audit = calculateVisualAudit(control, candidate, concern);

    expect(audit.changeFocus).toBeCloseTo(50, 8);
    expect(audit.outsidePreservation).toBe(0);
  });

  it("excludes pixels outside an explicit analysis domain", () => {
    const control = image(
      3,
      [20, 20, 20, 255],
      [20, 20, 20, 255],
      [20, 20, 20, 255],
    );
    const candidate = image(
      3,
      [20, 20, 20, 255],
      [20, 20, 20, 255],
      [255, 255, 255, 255],
    );
    const concern = image(3, [255, 255, 255, 255], [0, 0, 0, 255], [0, 0, 0, 255]);
    const face = image(3, [255, 255, 255, 255], [255, 255, 255, 255], [0, 0, 0, 255]);

    const audit = calculateVisualAudit(control, candidate, concern, { analysisMask: face });

    expect(audit.overallMeanDeltaE).toBe(0);
    expect(audit.outsidePreservation).toBe(100);
    expect(audit.concernPixelWeight).toBe(1);
    expect(audit.outsidePixelWeight).toBe(1);
  });

  it("rejects dimension mismatches rather than comparing misaligned pixels", () => {
    const onePixel = image(1, [0, 0, 0, 255]);
    const twoPixels = image(2, [0, 0, 0, 255], [0, 0, 0, 255]);

    expect(() => calculateVisualAudit(onePixel, twoPixels, onePixel)).toThrow(RangeError);
  });
});

describe("lowest qualifying recommendation", () => {
  const presets = [
    {
      id: "full",
      label: "Full",
      coverage: 70,
      concernVisualChange: 88,
      outsidePreservation: 65,
    },
    {
      id: "control",
      label: "Control",
      coverage: 0,
      concernVisualChange: 0,
      outsidePreservation: 100,
    },
    {
      id: "light",
      label: "Light",
      coverage: 20,
      concernVisualChange: 63,
      outsidePreservation: 94,
    },
    {
      id: "medium",
      label: "Medium",
      coverage: 45,
      concernVisualChange: 76,
      outsidePreservation: 81,
    },
  ] as const;

  it("chooses the lowest passing coverage without mutating input order", () => {
    const originalOrder = presets.map((preset) => preset.id);
    const recommendation = recommendLowestQualifyingPreset(presets, {
      minimumConcernChange: 55,
      minimumOutsidePreservation: 85,
    });

    expect(recommendation.status).toBe("recommended");
    expect(recommendation.preset?.id).toBe("light");
    expect(recommendation.nextPreset?.id).toBe("medium");
    expect(recommendation.incrementalConcernChange).toBe(13);
    expect(recommendation.preservationCost).toBe(13);
    expect(presets.map((preset) => preset.id)).toEqual(originalOrder);
  });

  it("can honestly recommend the control/no-product result", () => {
    const recommendation = recommendLowestQualifyingPreset(presets, {
      minimumConcernChange: 0,
      minimumOutsidePreservation: 98,
    });

    expect(recommendation.status).toBe("no-product-needed");
    expect(recommendation.preset?.id).toBe("control");
  });

  it("returns no-match when every candidate violates a boundary", () => {
    const recommendation = recommendLowestQualifyingPreset(presets, {
      minimumConcernChange: 95,
      minimumOutsidePreservation: 90,
    });

    expect(recommendation).toEqual(
      expect.objectContaining({ status: "no-match", preset: null, nextPreset: null }),
    );
  });
});
