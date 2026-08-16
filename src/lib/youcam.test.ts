import { describe, expect, it } from "vitest";
import sharp from "sharp";

import {
  YouCamError,
  buildMakeupEffects,
  normalizeConcernInputs,
  normalizeShade,
  parseCoveragePreset,
  parseMakeupProduct,
  prepareImageFile,
} from "./youcam";

describe("CoverKind YouCam request controls", () => {
  it("normalizes concern aliases and removes duplicates", () => {
    expect(normalizeConcernInputs(["redness, age_spot", "dark_circle_v2", "redness"])).toEqual([
      "redness",
      "spots",
      "dark-circles",
    ]);
  });

  it("uses the complete concern set when none is supplied", () => {
    expect(normalizeConcernInputs([])).toEqual(["redness", "acne", "spots", "dark-circles"]);
  });

  it("rejects unknown concern names with a public 400 error", () => {
    expect(() => normalizeConcernInputs(["wrinkles"])).toThrowError(YouCamError);
    try {
      normalizeConcernInputs(["wrinkles"]);
    } catch (error) {
      expect(error).toMatchObject({ code: "invalid_concern", status: 400 });
    }
  });

  it("parses only declared coverage presets", () => {
    expect(parseCoveragePreset("veil")).toBe("veil");
    expect(() => parseCoveragePreset("maximum")).toThrowError(YouCamError);
    expect(() => parseCoveragePreset("constructor")).toThrowError(YouCamError);
  });

  it("normalizes valid shades and rejects ambiguous values", () => {
    expect(normalizeShade("#eac595")).toBe("#EAC595");
    expect(() => normalizeShade("warm beige")).toThrowError(YouCamError);
  });

  it("defaults to foundation and explicitly accepts concealer", () => {
    expect(parseMakeupProduct(undefined)).toBe("foundation");
    expect(parseMakeupProduct("concealer")).toBe("concealer");
  });

  it("builds a true zero-product control with smoothing locked to zero", () => {
    expect(buildMakeupEffects("control", "#EAC595", "foundation")).toEqual([
      {
        category: "skin_smooth",
        skinSmoothStrength: 0,
        skinSmoothColorIntensity: 0,
      },
    ]);
  });

  it("changes only coverage across foundation presets", () => {
    const veil = buildMakeupEffects("veil", "#EAC595", "foundation");
    const full = buildMakeupEffects("full", "#EAC595", "foundation");
    expect(veil[0]).toEqual(full[0]);
    expect(veil[1]).toMatchObject({
      category: "foundation",
      palettes: [{ color: "#EAC595", colorIntensity: 90, glowIntensity: 8, coverageIntensity: 30 }],
    });
    expect(full[1]).toMatchObject({
      category: "foundation",
      palettes: [{ color: "#EAC595", colorIntensity: 90, glowIntensity: 8, coverageIntensity: 100 }],
    });
  });

  it("forwards an already-prepared image identically to both APIs", async () => {
    const source = await sharp({
      create: { width: 1_600, height: 1_067, channels: 3, background: "#d5a383" },
    })
      .png()
      .toBuffer();
    const file = new File([source], "prepared-portrait.png", { type: "image/png" });

    const analysis = await prepareImageFile(file, "skin-analysis");
    const render = await prepareImageFile(file, "makeup-vto");

    expect(analysis).toMatchObject({ width: 1_600, height: 1_067, contentType: "image/png" });
    expect(render).toMatchObject({ width: 1_600, height: 1_067, contentType: "image/png" });
    expect(Buffer.from(analysis.bytes).equals(source)).toBe(true);
    expect(Buffer.from(analysis.bytes).equals(Buffer.from(render.bytes))).toBe(true);
  });

  it("rejects oversized images that bypass browser preparation", async () => {
    const source = await sharp({
      create: { width: 2_400, height: 1_600, channels: 3, background: "#d5a383" },
    })
      .jpeg()
      .toBuffer();
    const file = new File([source], "oversized-portrait.jpg", { type: "image/jpeg" });

    await expect(prepareImageFile(file, "makeup-vto")).rejects.toMatchObject({
      code: "image_dimensions_too_large",
      status: 422,
    });
  });
});
