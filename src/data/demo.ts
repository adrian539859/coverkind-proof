export type CoverageId = "control" | "veil" | "balance" | "full";

export type ConcernId = "redness" | "acne" | "spots" | "dark-circles";

export type StudioStatus = "prepared" | "loading" | "live" | "error";

export interface AuditMetrics {
  /** Mean CIE76 difference inside the selected concern map, normalized to a declared ceiling. */
  concernChange: number;
  /** 100 minus normalized mean CIE76 outside the concern map. */
  outsidePreservation: number;
  /** Share of detected visual change concentrated near the selected concern region. */
  changeFocus: number;
  /** Additional concern-region difference available at the next coverage preset. */
  nextChange: number;
}

export interface CoverageLevel {
  id: CoverageId;
  label: string;
  coverage: number;
  eyebrow: string;
  description: string;
  assetKey: CoverageId;
}

export interface Concern {
  id: ConcernId;
  label: string;
  shortLabel: string;
  score: number;
  reading: string;
  mapNote: string;
  preferredChange: number;
  minimumPreservation: number;
  recommendation: CoverageId;
  metrics: Record<CoverageId, AuditMetrics>;
  maskAsset?: string;
}

export interface DemoAssets {
  original: string;
  control: string;
  veil: string;
  balance: string;
  full: string;
  concern: string;
  change?: string;
  changeBalance?: string;
  changeFull?: string;
}

export interface CoverKindDemo {
  subject: {
    name: string;
    description: string;
    disclosure: string;
  };
  product: {
    name: string;
    shade: string;
    finish: string;
  };
  levels: readonly CoverageLevel[];
  concerns: readonly Concern[];
  initialConcern: ConcernId;
  initialCoverage: CoverageId;
  receiptId: string;
}

export const DEFAULT_DEMO_ASSETS: DemoAssets = {
  original: "/demo/mina-original-v2.webp",
  control: "/demo/mina-control.webp",
  veil: "/demo/mina-veil.webp",
  balance: "/demo/mina-balance.webp",
  full: "/demo/mina-full.webp",
  concern: "/demo/mina-concern.png",
  change: "/demo/mina-change.png",
  changeBalance: "/demo/mina-change-balance.png",
  changeFull: "/demo/mina-change-full.png",
};

const controlMetrics: AuditMetrics = {
  concernChange: 0,
  outsidePreservation: 100,
  changeFocus: 0,
  nextChange: 0,
};

export const COVERAGE_LEVELS: readonly CoverageLevel[] = [
  {
    id: "control",
    label: "Bare",
    coverage: 0,
    eyebrow: "Bare face",
    description: "Mina before coverage, with her natural texture left visible.",
    assetKey: "control",
  },
  {
    id: "veil",
    label: "Veil",
    coverage: 30,
    eyebrow: "Light coverage",
    description: "A light first step for an easy, everyday finish.",
    assetKey: "veil",
  },
  {
    id: "balance",
    label: "Balance",
    coverage: 65,
    eyebrow: "Medium coverage",
    description: "A little more polish while still feeling unmistakably like Mina.",
    assetKey: "balance",
  },
  {
    id: "full",
    label: "Full",
    coverage: 100,
    eyebrow: "Fuller coverage",
    description: "The fullest look in Mina’s wardrobe of coverage choices.",
    assetKey: "full",
  },
];

export const DEMO_CONCERNS: readonly Concern[] = [
  {
    id: "redness",
    label: "Visible redness",
    shortLabel: "Redness",
    score: 75,
    reading: "Across cheeks",
    mapNote: "Mina’s focus · cheeks",
    preferredChange: 10,
    minimumPreservation: 90,
    recommendation: "veil",
    maskAsset: "/demo/masks/redness.png",
    metrics: {
      control: { ...controlMetrics, nextChange: 11 },
      veil: { concernChange: 11, outsidePreservation: 91, changeFocus: 6, nextChange: 0 },
      balance: { concernChange: 10, outsidePreservation: 92, changeFocus: 6, nextChange: 0 },
      full: { concernChange: 10, outsidePreservation: 92, changeFocus: 6, nextChange: 0 },
    },
  },
  {
    id: "acne",
    label: "Acne / blemishes",
    shortLabel: "Blemishes",
    score: 83,
    reading: "Small blemishes",
    mapNote: "Mina’s focus · visible blemishes",
    preferredChange: 13,
    minimumPreservation: 90,
    recommendation: "veil",
    maskAsset: "/demo/masks/acne.png",
    metrics: {
      control: { ...controlMetrics, nextChange: 14 },
      veil: { concernChange: 14, outsidePreservation: 91, changeFocus: 0, nextChange: 1 },
      balance: { concernChange: 15, outsidePreservation: 92, changeFocus: 0, nextChange: 0 },
      full: { concernChange: 15, outsidePreservation: 92, changeFocus: 0, nextChange: 0 },
    },
  },
  {
    id: "spots",
    label: "Visible spots",
    shortLabel: "Spots",
    score: 80,
    reading: "Freckles & spots",
    mapNote: "Mina’s focus · visible spots",
    preferredChange: 20,
    minimumPreservation: 90,
    recommendation: "balance",
    maskAsset: "/demo/masks/age_spot.png",
    metrics: {
      control: { ...controlMetrics, nextChange: 18 },
      veil: { concernChange: 18, outsidePreservation: 91, changeFocus: 0, nextChange: 3 },
      balance: { concernChange: 21, outsidePreservation: 92, changeFocus: 0, nextChange: 1 },
      full: { concernChange: 22, outsidePreservation: 92, changeFocus: 0, nextChange: 0 },
    },
  },
  {
    id: "dark-circles",
    label: "Dark circles",
    shortLabel: "Dark circles",
    score: 77,
    reading: "Under eyes",
    mapNote: "Mina’s focus · under eyes",
    preferredChange: 10,
    minimumPreservation: 90,
    recommendation: "veil",
    maskAsset: "/demo/masks/dark_circle_v2.png",
    metrics: {
      control: { ...controlMetrics, nextChange: 11 },
      veil: { concernChange: 11, outsidePreservation: 91, changeFocus: 0, nextChange: 1 },
      balance: { concernChange: 12, outsidePreservation: 92, changeFocus: 0, nextChange: 0 },
      full: { concernChange: 12, outsidePreservation: 92, changeFocus: 0, nextChange: 0 },
    },
  },
];

export const coverKindDemo: CoverKindDemo = {
  subject: {
    name: "Mina",
    description: "Original AI-created model",
    disclosure: "No real person represented",
  },
  product: {
    name: "CoverKind Skin Veil",
    shade: "Mina’s shade",
    finish: "Natural finish",
  },
  levels: COVERAGE_LEVELS,
  concerns: DEMO_CONCERNS,
  initialConcern: "redness",
  initialCoverage: "full",
  receiptId: "CK–MINA–001",
};
