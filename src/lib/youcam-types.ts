/**
 * Public and upstream types for CoverKind's deliberately narrow YouCam pipeline.
 *
 * Keep this module free of secrets and server-only imports: client components may
 * safely import its public response types and preset constants.
 */

export const SKIN_CONCERNS = {
  acne: {
    action: "acne",
    label: "Blemishes",
  },
  redness: {
    action: "redness",
    label: "Visible redness",
  },
  spots: {
    action: "age_spot",
    label: "Visible spots",
  },
  "dark-circles": {
    action: "dark_circle_v2",
    label: "Dark circles",
  },
} as const;

export type ConcernId = keyof typeof SKIN_CONCERNS;
export type SkinConcernAction = (typeof SKIN_CONCERNS)[ConcernId]["action"];

export const DEFAULT_CONCERNS = [
  "redness",
  "acne",
  "spots",
  "dark-circles",
] as const satisfies readonly ConcernId[];

export const COVERAGE_PRESETS = {
  control: { label: "Bare", coverage: 0 },
  veil: { label: "Veil", coverage: 30 },
  balance: { label: "Balance", coverage: 65 },
  full: { label: "Full", coverage: 100 },
} as const;

export type CoveragePreset = keyof typeof COVERAGE_PRESETS;
export type MakeupProduct = "foundation" | "concealer";

export const DEFAULT_MAKEUP_SHADE = "#DBA78F";

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface PreparedYouCamImage extends ImageDimensions {
  bytes: Uint8Array;
  contentType: "image/jpeg" | "image/png";
  fileName: string;
  size: number;
}

export interface AnalysisConcern {
  id: ConcernId;
  type: SkinConcernAction;
  label: string;
  region?: string;
  /** YouCam's consumer-facing, calibrated score. This is not a diagnosis. */
  uiScore?: number;
  /** YouCam's model score. This is not a diagnosis. */
  rawScore?: number;
  /** Persisted copies of the API masks; no expiring signed URLs leave the server. */
  maskDataUrls: string[];
}

export interface AnalyzeResponse {
  analysis: {
    taskId: string;
    concerns: AnalysisConcern[];
    completedAt: string;
  };
  input: ImageDimensions & {
    concerns: ConcernId[];
  };
  meta: {
    engine: "skin-analysis-v2.1";
    masks: "raw";
    scoreDisclosure: string;
  };
}

export interface RenderReceipt {
  taskId: string;
  preset: CoveragePreset;
  coverage: number;
  shade: string;
  product: MakeupProduct;
  smoothing: {
    skinSmoothStrength: 0;
    skinSmoothColorIntensity: 0;
  };
  controlledVariable: "coverage";
}

export interface RenderedMakeup {
  bytes: Uint8Array;
  contentType: string;
  receipt: RenderReceipt;
}

export interface YouCamPublicError {
  error: {
    code: string;
    message: string;
    retryable: boolean;
  };
}

// Minimal upstream response contracts. YouCam wraps normal responses in
// `{ status, data }`; the file endpoint has historically also returned `files`
// at the top level, so the client accepts both documented shapes.
export interface YouCamEnvelope<T> {
  status?: number;
  data?: T;
  error?: string;
  error_code?: string;
}

export interface YouCamUploadInstruction {
  method?: string;
  url?: string;
  headers?: Record<string, string | number>;
}

export interface YouCamRegisteredFile {
  content_type?: string;
  file_name?: string;
  file_id?: string;
  requests?: YouCamUploadInstruction[];
}

export interface YouCamFileData {
  files?: YouCamRegisteredFile[];
}

export interface YouCamTaskCreatedData {
  task_id?: string;
}

export type YouCamTaskStatus =
  | "queued"
  | "processing"
  | "running"
  | "success"
  | "error"
  | "failed";

export interface YouCamTaskData<T> {
  task_status?: YouCamTaskStatus;
  error?: string;
  error_message?: string;
  results?: T;
}

export interface YouCamSkinOutput {
  type?: string;
  region?: string;
  raw_score?: number;
  ui_score?: number;
  score?: number;
  mask_urls?: string[];
}

export interface YouCamSkinResults {
  output?: YouCamSkinOutput[];
}

export interface YouCamMakeupResultAsset {
  /** Signed result URL, documented as valid for two hours. */
  url?: string;
  download_url?: string;
}

export type YouCamMakeupResults = YouCamMakeupResultAsset | YouCamMakeupResultAsset[];

export interface SkinSmoothEffect {
  category: "skin_smooth";
  skinSmoothStrength: 0;
  skinSmoothColorIntensity: 0;
}

export interface FoundationEffect {
  category: "foundation";
  palettes: Array<{
    color: string;
    colorIntensity: number;
    glowIntensity: number;
    coverageIntensity: number;
  }>;
}

export interface ConcealerEffect {
  category: "concealer";
  palettes: Array<{
    color: string;
    colorIntensity: number;
    colorUnderEyeIntensity: number;
    coverageLevel: number;
  }>;
}

export type CoverKindMakeupEffect = SkinSmoothEffect | FoundationEffect | ConcealerEffect;
