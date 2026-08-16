import {
  COVERAGE_PRESETS,
  DEFAULT_CONCERNS,
  DEFAULT_MAKEUP_SHADE,
  SKIN_CONCERNS,
  type AnalysisConcern,
  type ConcernId,
  type CoverKindMakeupEffect,
  type CoveragePreset,
  type MakeupProduct,
  type PreparedYouCamImage,
  type RenderedMakeup,
  type SkinConcernAction,
  type YouCamEnvelope,
  type YouCamFileData,
  type YouCamMakeupResults,
  type YouCamPublicError,
  type YouCamSkinResults,
  type YouCamTaskCreatedData,
  type YouCamTaskData,
} from "./youcam-types";

const API_ORIGIN = "https://yce-api-01.makeupar.com";

const ENDPOINTS = {
  skinFile: "/s2s/v2.1/file/skin-analysis",
  skinTask: "/s2s/v2.1/task/skin-analysis",
  makeupFile: "/s2s/v2.0/file/makeup-vto",
  makeupTask: "/s2s/v2.0/task/makeup-vto",
} as const;

export const MAX_IMAGE_BYTES = 10_000_000;
const MAX_RESULT_BYTES = 12_000_000;
const MAX_MASK_BYTES = 3_000_000;
const MAX_MASK_AGGREGATE_BYTES = 6_000_000;
const MAX_PREPARED_IMAGE_EDGE = 1_600;
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;
const DEFAULT_POLL_TIMEOUT_MS = 50_000;
const DEFAULT_POLL_INTERVAL_MS = 1_000;

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
type ImagePurpose = "skin-analysis" | "makeup-vto";

interface YouCamClientOptions {
  apiKey: string;
  fetchImpl?: FetchLike;
  requestTimeoutMs?: number;
  pollTimeoutMs?: number;
  pollIntervalMs?: number;
}

interface DownloadedImage {
  bytes: Uint8Array;
  contentType: string;
}

export class YouCamError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;

  constructor(
    code: string,
    message: string,
    options: { status?: number; retryable?: boolean; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "YouCamError";
    this.code = code;
    this.status = options.status ?? 500;
    this.retryable = options.retryable ?? false;
  }
}

const concernAliases: Readonly<Record<string, ConcernId>> = {
  acne: "acne",
  blemish: "acne",
  blemishes: "acne",
  redness: "redness",
  "visible-redness": "redness",
  spot: "spots",
  spots: "spots",
  "age-spot": "spots",
  "age-spots": "spots",
  age_spot: "spots",
  "dark-circle": "dark-circles",
  "dark-circles": "dark-circles",
  dark_circle: "dark-circles",
  dark_circle_v2: "dark-circles",
};

function flattenConcernValues(values: readonly string[]): string[] {
  const flattened: string[] = [];

  for (const rawValue of values) {
    const value = rawValue.trim();
    if (!value) continue;

    if (value.startsWith("[")) {
      try {
        const parsed: unknown = JSON.parse(value);
        if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
          flattened.push(...parsed);
          continue;
        }
      } catch {
        // The normal validation below produces a consistent public error.
      }
    }

    flattened.push(...value.split(","));
  }

  return flattened;
}

export function normalizeConcernInputs(values: readonly string[]): ConcernId[] {
  const flattened = flattenConcernValues(values);
  if (flattened.length === 0) return [...DEFAULT_CONCERNS];

  const concerns: ConcernId[] = [];
  for (const rawValue of flattened) {
    const normalized = rawValue.trim().toLowerCase().replaceAll(" ", "-");
    const concern = Object.hasOwn(concernAliases, normalized)
      ? concernAliases[normalized]
      : undefined;
    if (!concern) {
      throw new YouCamError(
        "invalid_concern",
        `Unsupported concern “${rawValue.trim()}”. Choose redness, acne, spots, or dark-circles.`,
        { status: 400 },
      );
    }
    if (!concerns.includes(concern)) concerns.push(concern);
  }

  if (concerns.length === 0) return [...DEFAULT_CONCERNS];
  return concerns;
}

export function parseCoveragePreset(value: unknown): CoveragePreset {
  if (typeof value === "string" && Object.hasOwn(COVERAGE_PRESETS, value)) {
    return value as CoveragePreset;
  }
  throw new YouCamError(
    "invalid_preset",
    "Preset must be one of: control, veil, balance, or full.",
    { status: 400 },
  );
}

export function parseMakeupProduct(value: unknown): MakeupProduct {
  if (value === undefined || value === null || value === "") return "foundation";
  if (value === "foundation" || value === "concealer") return value;
  throw new YouCamError(
    "invalid_product",
    "Product must be foundation or concealer.",
    { status: 400 },
  );
}

export function normalizeShade(value: unknown): string {
  if (value === undefined || value === null || value === "") return DEFAULT_MAKEUP_SHADE;
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new YouCamError("invalid_shade", "Shade must be a six-digit hex color such as #EAC595.", {
      status: 400,
    });
  }
  return value.toUpperCase();
}

export function buildMakeupEffects(
  preset: CoveragePreset,
  shade: string,
  product: MakeupProduct,
): CoverKindMakeupEffect[] {
  const coverage = COVERAGE_PRESETS[preset].coverage;
  const zeroSmooth = {
    category: "skin_smooth" as const,
    skinSmoothStrength: 0 as const,
    skinSmoothColorIntensity: 0 as const,
  };

  // A true comparison control contains no color product at all. Keeping the
  // zero-smooth effect explicit also prevents YouCam's documented default of 50.
  if (preset === "control") return [zeroSmooth];

  if (product === "concealer") {
    return [
      zeroSmooth,
      {
        category: "concealer",
        palettes: [
          {
            color: shade,
            colorIntensity: 50,
            colorUnderEyeIntensity: 50,
            coverageLevel: coverage,
          },
        ],
      },
    ];
  }

  return [
    zeroSmooth,
    {
      category: "foundation",
      palettes: [
          {
            color: shade,
            colorIntensity: 90,
            glowIntensity: 8,
            coverageIntensity: coverage,
        },
      ],
    },
  ];
}

function extractMakeupResultUrl(results: YouCamMakeupResults): string | undefined {
  const assets = Array.isArray(results) ? results : [results];
  const asset = assets.find(
    (candidate) =>
      typeof candidate?.url === "string" || typeof candidate?.download_url === "string",
  );
  return asset?.url ?? asset?.download_url;
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] * 0x1000000 +
    bytes[offset + 1] * 0x10000 +
    bytes[offset + 2] * 0x100 +
    bytes[offset + 3]
  );
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 24 || !signature.every((byte, index) => bytes[index] === byte)) return null;
  if (String.fromCharCode(...bytes.slice(12, 16)) !== "IHDR") return null;
  return { width: readUint32(bytes, 16), height: readUint32(bytes, 20) };
}

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const startOfFrameMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);
  let offset = 2;

  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;

    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 1 >= bytes.length) break;

    const segmentLength = bytes[offset] * 256 + bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;

    if (startOfFrameMarkers.has(marker) && segmentLength >= 7) {
      return {
        height: bytes[offset + 3] * 256 + bytes[offset + 4],
        width: bytes[offset + 5] * 256 + bytes[offset + 6],
      };
    }
    offset += segmentLength;
  }

  return null;
}

function sanitizedFileName(originalName: string, contentType: "image/jpeg" | "image/png"): string {
  const stem = originalName
    .replace(/\.[^.]*$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return `${stem || "coverkind-selfie"}.${contentType === "image/png" ? "png" : "jpg"}`;
}

export async function prepareImageFile(
  image: File,
  purpose: ImagePurpose,
): Promise<PreparedYouCamImage> {
  if (image.size <= 0) {
    throw new YouCamError("empty_image", "The uploaded image is empty.", { status: 400 });
  }
  if (image.size > MAX_IMAGE_BYTES) {
    throw new YouCamError("image_too_large", "Use a JPEG or PNG smaller than 10 MB.", {
      status: 413,
    });
  }

  const declaredType = image.type.toLowerCase() === "image/jpg" ? "image/jpeg" : image.type.toLowerCase();
  if (declaredType !== "image/jpeg" && declaredType !== "image/png") {
    throw new YouCamError("unsupported_image_type", "Use a JPEG or PNG image.", { status: 415 });
  }

  const bytes = new Uint8Array(await image.arrayBuffer());
  const png = pngDimensions(bytes);
  const jpeg = jpegDimensions(bytes);
  const detectedType = png ? "image/png" : jpeg ? "image/jpeg" : null;
  if (!detectedType || detectedType !== declaredType) {
    throw new YouCamError(
      "invalid_image",
      "The file contents do not match a valid JPEG or PNG image.",
      { status: 422 },
    );
  }

  const sourceDimensions = png ?? jpeg;
  if (!sourceDimensions || sourceDimensions.width <= 0 || sourceDimensions.height <= 0) {
    throw new YouCamError("invalid_image", "The image dimensions could not be read.", { status: 422 });
  }

  const dimensions = sourceDimensions;

  // The browser prepares a metadata-free JPEG before this route is called.
  // Keep the edge runtime responsible only for validation and byte forwarding.
  if (Math.max(dimensions.width, dimensions.height) > MAX_PREPARED_IMAGE_EDGE) {
    throw new YouCamError(
      "image_dimensions_too_large",
      "This portrait is too large to prepare. Please choose it again and retry.",
      { status: 422 },
    );
  }

  if (purpose === "skin-analysis" && Math.min(dimensions.width, dimensions.height) < 480) {
    throw new YouCamError(
      "skin_image_too_small",
      "Skin Analysis needs an image whose shortest side is at least 480 px.",
      { status: 422 },
    );
  }
  return {
    bytes,
    contentType: detectedType,
    fileName: sanitizedFileName(image.name, detectedType),
    size: bytes.byteLength,
    ...dimensions,
  };
}

function getServerApiKey(): string {
  const apiKey = process.env.YOUCAM_API_KEY?.trim();
  if (!apiKey) {
    throw new YouCamError(
      "youcam_not_configured",
      "The live YouCam demo is not configured yet.",
      { status: 503 },
    );
  }
  return apiKey;
}

function mapUpstreamError(
  httpStatus: number,
  body: YouCamEnvelope<unknown> | undefined,
): YouCamError {
  const upstreamCode = body?.error_code ?? `upstream_http_${httpStatus}`;
  const upstreamMessage = body?.error;

  if (["InvalidApiKey", "InactiveApiKey", "ExpiredApiKey"].includes(upstreamCode)) {
    return new YouCamError(
      "youcam_not_configured",
      "The live YouCam demo is temporarily unavailable.",
      { status: 503 },
    );
  }
  if (upstreamCode === "CreditInsufficiency") {
    return new YouCamError(
      "youcam_units_unavailable",
      "The live demo is temporarily out of YouCam API units.",
      { status: 402 },
    );
  }
  if (httpStatus === 429 || upstreamCode === "TooManyRequests") {
    return new YouCamError("youcam_rate_limited", "The live demo is busy. Try again shortly.", {
      status: 429,
      retryable: true,
    });
  }
  if (upstreamCode === "TaskTimeout") {
    return new YouCamError("youcam_task_timeout", "YouCam took too long to finish this image.", {
      status: 504,
      retryable: true,
    });
  }
  if (upstreamCode === "InvalidParameters" || upstreamCode.startsWith("error_")) {
    return new YouCamError(
      upstreamCode,
      upstreamMessage || "YouCam could not use this image. Try a clear, front-facing portrait.",
      { status: 422 },
    );
  }
  if (httpStatus >= 500) {
    return new YouCamError("youcam_upstream_error", "YouCam could not finish this request.", {
      status: 502,
      retryable: true,
    });
  }
  return new YouCamError(
    upstreamCode,
    upstreamMessage || "YouCam rejected this request. Try a different front-facing portrait.",
    { status: 502 },
  );
}

function assertTrustedAssetUrl(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new YouCamError("invalid_upstream_url", "YouCam returned an invalid asset URL.", {
      status: 502,
    });
  }

  const hostname = url.hostname.toLowerCase();
  const trusted = ["amazonaws.com", "makeupar.com", "perfectcorp.com", "cloudfront.net"].some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    !trusted
  ) {
    throw new YouCamError("untrusted_upstream_url", "YouCam returned an untrusted asset URL.", {
      status: 502,
    });
  }

  return url.toString();
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export class YouCamClient {
  private readonly apiKey: string;
  private readonly fetchImpl: FetchLike;
  private readonly requestTimeoutMs: number;
  private readonly pollTimeoutMs: number;
  private readonly pollIntervalMs: number;

  constructor(options: YouCamClientOptions) {
    if (!options.apiKey.trim()) throw new Error("YouCamClient requires an API key.");
    this.apiKey = options.apiKey.trim();
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    this.pollTimeoutMs = options.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS;
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  }

  private async fetchWithTimeout(input: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    try {
      return await this.fetchImpl(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new YouCamError("youcam_request_timeout", "YouCam did not respond in time.", {
          status: 504,
          retryable: true,
          cause: error,
        });
      }
      throw new YouCamError("youcam_network_error", "The live YouCam service could not be reached.", {
        status: 502,
        retryable: true,
        cause: error,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  private async requestJson<T>(path: string, init: RequestInit = {}): Promise<YouCamEnvelope<T>> {
    const response = await this.fetchWithTimeout(`${API_ORIGIN}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${this.apiKey}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });

    let body: YouCamEnvelope<T> | undefined;
    try {
      body = (await response.json()) as YouCamEnvelope<T>;
    } catch (error) {
      if (!response.ok) throw mapUpstreamError(response.status, undefined);
      throw new YouCamError("invalid_youcam_response", "YouCam returned an unreadable response.", {
        status: 502,
        cause: error,
      });
    }

    if (!response.ok || (typeof body.status === "number" && body.status >= 400)) {
      throw mapUpstreamError(response.status, body);
    }
    return body;
  }

  private async registerAndUpload(
    image: PreparedYouCamImage,
    feature: "skin" | "makeup",
  ): Promise<string> {
    const endpoint = feature === "skin" ? ENDPOINTS.skinFile : ENDPOINTS.makeupFile;
    const response = await this.requestJson<YouCamFileData>(endpoint, {
      method: "POST",
      body: JSON.stringify({
        files: [
          {
            content_type: image.contentType,
            file_name: image.fileName,
            file_size: image.size,
          },
        ],
      }),
    });

    const legacyRoot = response as YouCamEnvelope<YouCamFileData> & YouCamFileData;
    const registered = response.data?.files?.[0] ?? legacyRoot.files?.[0];
    const instruction = registered?.requests?.[0];
    if (!registered?.file_id || !instruction?.url) {
      throw new YouCamError(
        "invalid_upload_registration",
        "YouCam did not provide a file upload destination.",
        { status: 502 },
      );
    }

    const method = (instruction.method ?? "PUT").toUpperCase();
    if (method !== "PUT" && method !== "POST") {
      throw new YouCamError("invalid_upload_method", "YouCam returned an invalid upload method.", {
        status: 502,
      });
    }

    const headers = new Headers();
    for (const [name, value] of Object.entries(instruction.headers ?? {})) {
      const lowerName = name.toLowerCase();
      if (["authorization", "cookie", "host", "connection", "transfer-encoding"].includes(lowerName)) {
        continue;
      }
      headers.set(name, String(value));
    }
    if (!headers.has("Content-Type")) headers.set("Content-Type", image.contentType);
    if (!headers.has("Content-Length")) headers.set("Content-Length", String(image.size));

    const uploadResponse = await this.fetchWithTimeout(assertTrustedAssetUrl(instruction.url), {
      method,
      headers,
      body: image.bytes.slice().buffer,
      cache: "no-store",
      redirect: "error",
    });
    if (!uploadResponse.ok) {
      throw new YouCamError("youcam_upload_failed", "The selfie could not be uploaded to YouCam.", {
        status: 502,
        retryable: uploadResponse.status >= 500,
      });
    }

    return registered.file_id;
  }

  private async startTask(path: string, payload: Record<string, unknown>): Promise<string> {
    const response = await this.requestJson<YouCamTaskCreatedData>(path, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const taskId = response.data?.task_id;
    if (!taskId) {
      throw new YouCamError("invalid_task_response", "YouCam did not return a task ID.", {
        status: 502,
      });
    }
    return taskId;
  }

  private async pollTask<T>(taskPath: string, taskId: string): Promise<T> {
    const deadline = Date.now() + this.pollTimeoutMs;
    let interval = this.pollIntervalMs;

    while (Date.now() < deadline) {
      const response = await this.requestJson<YouCamTaskData<T>>(
        `${taskPath}/${encodeURIComponent(taskId)}`,
      );
      const data = response.data;
      if (data?.task_status === "success") {
        if (data.results === undefined) {
          throw new YouCamError("missing_task_result", "YouCam completed without a result.", {
            status: 502,
          });
        }
        return data.results;
      }
      if (data?.task_status === "error" || data?.task_status === "failed") {
        throw new YouCamError(
          data.error || "youcam_engine_error",
          data.error_message || "YouCam could not process this portrait.",
          { status: 422 },
        );
      }
      if (
        data?.task_status !== "queued" &&
        data?.task_status !== "processing" &&
        data?.task_status !== "running"
      ) {
        throw new YouCamError("invalid_task_status", "YouCam returned an invalid task status.", {
          status: 502,
        });
      }

      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      await sleep(Math.min(interval, remaining));
      interval = Math.min(4_000, Math.round(interval * 1.5));
    }

    throw new YouCamError("youcam_poll_timeout", "YouCam is still working on this portrait.", {
      status: 504,
      retryable: true,
    });
  }

  private async downloadImage(rawUrl: string, maximumBytes = MAX_RESULT_BYTES): Promise<DownloadedImage> {
    const response = await this.fetchWithTimeout(assertTrustedAssetUrl(rawUrl), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "image/png,image/jpeg,image/webp" },
    });
    if (!response.ok) {
      throw new YouCamError("result_download_failed", "The YouCam result could not be downloaded.", {
        status: 502,
        retryable: response.status >= 500,
      });
    }

    const announcedLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(announcedLength) && announcedLength > maximumBytes) {
      throw new YouCamError("result_too_large", "The YouCam result was unexpectedly large.", {
        status: 502,
      });
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > maximumBytes) {
      throw new YouCamError("invalid_result_image", "YouCam returned an invalid result image.", {
        status: 502,
      });
    }

    const declaredType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    const detectedType = pngDimensions(bytes)
      ? "image/png"
      : jpegDimensions(bytes)
        ? "image/jpeg"
        : undefined;
    const contentType = declaredType?.startsWith("image/") ? declaredType : detectedType;
    if (!contentType) {
      throw new YouCamError("invalid_result_image", "YouCam returned a non-image result.", {
        status: 502,
      });
    }

    return { bytes, contentType };
  }

  async analyzeSkin(
    image: PreparedYouCamImage,
    concernIds: readonly ConcernId[],
  ): Promise<{ taskId: string; concerns: AnalysisConcern[] }> {
    const fileId = await this.registerAndUpload(image, "skin");
    const actions = concernIds.map((concern) => SKIN_CONCERNS[concern].action);
    const taskId = await this.startTask(ENDPOINTS.skinTask, {
      src_file_id: fileId,
      dst_actions: actions,
      miniserver_args: { enable_mask_overlay: false },
      format: "json",
    });
    const results = await this.pollTask<YouCamSkinResults>(ENDPOINTS.skinTask, taskId);
    if (!Array.isArray(results.output)) {
      throw new YouCamError("invalid_skin_result", "YouCam returned an invalid Skin Analysis result.", {
        status: 502,
      });
    }

    const actionToId = new Map<SkinConcernAction, ConcernId>(
      concernIds.map((id) => [SKIN_CONCERNS[id].action, id]),
    );
    const relevantOutputs = results.output.filter(
      (output) => typeof output.type === "string" && actionToId.has(output.type as SkinConcernAction),
    );

    const concerns = await Promise.all(
      relevantOutputs.map(async (output): Promise<AnalysisConcern> => {
        const action = output.type as SkinConcernAction;
        const id = actionToId.get(action);
        if (!id) throw new YouCamError("invalid_skin_result", "YouCam returned an unknown concern.");

        const urls = Array.isArray(output.mask_urls) ? output.mask_urls.slice(0, 1) : [];
        const masks = await Promise.all(
          urls.map((url) => this.downloadImage(url, MAX_MASK_BYTES)),
        );
        return {
          id,
          type: action,
          label: SKIN_CONCERNS[id].label,
          ...(typeof output.region === "string" ? { region: output.region } : {}),
          ...(typeof output.ui_score === "number" ? { uiScore: output.ui_score } : {}),
          ...(typeof output.raw_score === "number" ? { rawScore: output.raw_score } : {}),
          maskDataUrls: masks.map(
            (mask) => `data:${mask.contentType};base64,${Buffer.from(mask.bytes).toString("base64")}`,
          ),
        };
      }),
    );

    const aggregateMaskBytes = concerns.reduce(
      (total, concern) =>
        total + concern.maskDataUrls.reduce((size, dataUrl) => size + dataUrl.length, 0),
      0,
    );
    if (aggregateMaskBytes > MAX_MASK_AGGREGATE_BYTES * 1.38) {
      throw new YouCamError(
        "skin_masks_too_large",
        "YouCam returned concern masks that were too large to display safely.",
        { status: 502 },
      );
    }

    return { taskId, concerns };
  }

  async renderMakeup(
    image: PreparedYouCamImage,
    preset: CoveragePreset,
    shade: string,
    product: MakeupProduct,
  ): Promise<RenderedMakeup> {
    const fileId = await this.registerAndUpload(image, "makeup");
    const effects = buildMakeupEffects(preset, shade, product);
    const taskId = await this.startTask(ENDPOINTS.makeupTask, {
      src_file_id: fileId,
      version: "1.0",
      effects,
    });
    const results = await this.pollTask<YouCamMakeupResults>(ENDPOINTS.makeupTask, taskId);
    const resultUrl = extractMakeupResultUrl(results);
    if (!resultUrl) {
      throw new YouCamError("invalid_makeup_result", "YouCam returned no makeup image.", {
        status: 502,
      });
    }

    // YouCam's signed result URL expires after two hours, so retrieve the bytes
    // before returning. The browser receives a stable same-origin response.
    const rendered = await this.downloadImage(resultUrl);
    return {
      ...rendered,
      receipt: {
        taskId,
        preset,
        coverage: COVERAGE_PRESETS[preset].coverage,
        shade,
        product,
        smoothing: {
          skinSmoothStrength: 0,
          skinSmoothColorIntensity: 0,
        },
        controlledVariable: "coverage",
      },
    };
  }
}

export function createYouCamClient(): YouCamClient {
  return new YouCamClient({ apiKey: getServerApiKey() });
}

export function toPublicYouCamError(error: unknown): {
  status: number;
  body: YouCamPublicError;
} {
  const known =
    error instanceof YouCamError
      ? error
      : new YouCamError("internal_error", "The live demo could not finish this request.", {
          status: 500,
          cause: error,
        });
  return {
    status: known.status,
    body: {
      error: {
        code: known.code,
        message: known.message,
        retryable: known.retryable,
      },
    },
  };
}
