"use client";

import {
  AlertCircle,
  ArrowRight,
  Check,
  ImagePlus,
  LoaderCircle,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";

import { ChangeLens } from "@/components/ChangeLens";
import {
  COVERAGE_PRESETS,
  DEFAULT_CONCERNS,
  DEFAULT_MAKEUP_SHADE,
  type AnalyzeResponse,
  type ConcernId,
  type CoveragePreset,
  type YouCamPublicError,
} from "@/lib/youcam-types";

import styles from "./LiveProof.module.css";

const MAX_FILE_BYTES = 10_000_000;
const MAX_RENDER_DIMENSION = 1_600;
const MIN_ANALYSIS_DIMENSION = 480;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const PRESET_ORDER = Object.keys(COVERAGE_PRESETS) as CoveragePreset[];

type Phase =
  | "empty"
  | "ready"
  | "preparing"
  | "analyzing"
  | "rendering"
  | "complete"
  | "cancelled"
  | "error";

type CompleteRenders = Record<CoveragePreset, string>;

interface DecodedImage {
  element: HTMLImageElement;
  revoke: () => void;
}

const isRunningPhase = (phase: Phase): boolean =>
  phase === "preparing" || phase === "analyzing" || phase === "rendering";

const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === "AbortError";

function formatBytes(bytes: number): string {
  return bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1_000))} KB`;
}

function validateSourceFile(file: File): string | null {
  const normalizedType = file.type.toLowerCase() === "image/jpg" ? "image/jpeg" : file.type;
  if (!ACCEPTED_TYPES.has(normalizedType)) {
    return "Choose a JPEG, PNG, or WebP portrait.";
  }
  if (file.size <= 0) return "That image file is empty.";
  if (file.size > MAX_FILE_BYTES) return "Choose an image smaller than 10 MB.";
  return null;
}

function decodeBrowserImage(file: File, signal: AbortSignal): Promise<DecodedImage> {
  const objectUrl = URL.createObjectURL(file);

  return new Promise((resolve, reject) => {
    const image = new Image();

    const cleanListeners = () => {
      image.onload = null;
      image.onerror = null;
      signal.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      cleanListeners();
      URL.revokeObjectURL(objectUrl);
      reject(new DOMException("The proof run was cancelled.", "AbortError"));
    };

    image.onload = () => {
      cleanListeners();
      resolve({
        element: image,
        revoke: () => URL.revokeObjectURL(objectUrl),
      });
    };
    image.onerror = () => {
      cleanListeners();
      URL.revokeObjectURL(objectUrl);
      reject(new Error("This image could not be decoded. Try exporting it as a JPEG or PNG."));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    image.src = objectUrl;
  });
}

function canvasToJpeg(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (signal.aborted) {
          reject(new DOMException("The proof run was cancelled.", "AbortError"));
        } else if (!blob) {
          reject(new Error("We couldn’t get this portrait ready. Try another photo."));
        } else {
          resolve(blob);
        }
      },
      "image/jpeg",
      0.93,
    );
  });
}

/**
 * Decode every portrait locally and send one predictable, metadata-free JPEG.
 * This keeps the live demo portable to an edge runtime without native image tools.
 */
async function prepareUploadFile(file: File, signal: AbortSignal): Promise<File> {
  const decoded = await decodeBrowserImage(file, signal);

  try {
    if (signal.aborted) throw new DOMException("The proof run was cancelled.", "AbortError");

    const width = decoded.element.naturalWidth;
    const height = decoded.element.naturalHeight;
    if (!width || !height) throw new Error("The portrait dimensions could not be read.");
    if (Math.min(width, height) < MIN_ANALYSIS_DIMENSION) {
      throw new Error("Use a portrait whose shortest side is at least 480 px.");
    }

    const scale = Math.min(1, MAX_RENDER_DIMENSION / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    if (Math.min(targetWidth, targetHeight) < MIN_ANALYSIS_DIMENSION) {
      throw new Error(
        "This portrait is too wide for a clear comparison. Choose a closer face photo.",
      );
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("We couldn’t get this portrait ready on your device.");

    context.fillStyle = "#f4f0e8";
    context.fillRect(0, 0, targetWidth, targetHeight);
    context.drawImage(decoded.element, 0, 0, targetWidth, targetHeight);

    const blob = await canvasToJpeg(canvas, signal);
    if (blob.size > MAX_FILE_BYTES) {
      throw new Error("This portrait is still larger than 10 MB. Try a smaller image.");
    }

    const stem = file.name.replace(/\.[^.]+$/, "") || "coverkind-portrait";
    return new File([blob], `${stem}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } finally {
    decoded.revoke();
  }
}

async function readPublicError(response: Response): Promise<string> {
  const fallback = `We couldn’t finish your looks (${response.status}). Please try again.`;
  try {
    const payload = (await response.json()) as Partial<YouCamPublicError>;
    return payload.error?.message || fallback;
  } catch {
    return fallback;
  }
}

function assertAnalyzeResponse(payload: unknown): AnalyzeResponse {
  if (
    !payload ||
    typeof payload !== "object" ||
    !("analysis" in payload) ||
    !payload.analysis ||
    typeof payload.analysis !== "object" ||
    !("concerns" in payload.analysis) ||
    !Array.isArray(payload.analysis.concerns)
  ) {
    throw new Error("We couldn’t read your results. Please try another portrait.");
  }
  return payload as AnalyzeResponse;
}

function phaseProgress(phase: Phase, renderedCount: number): number {
  if (phase === "complete") return 100;
  if (phase === "preparing") return 8;
  if (phase === "analyzing") return 30;
  if (phase === "rendering") return 42 + renderedCount * 14;
  return 0;
}

function phaseLabel(phase: Phase, renderedCount: number): string {
  if (phase === "preparing") return "Getting your portrait ready";
  if (phase === "analyzing") return "Finding what you may want to soften";
  if (phase === "rendering") return `Trying coverage look ${Math.min(renderedCount + 1, 4)} of 4`;
  if (phase === "complete") return "Your four looks are ready";
  if (phase === "cancelled") return "Run cancelled";
  if (phase === "error") return "Something went wrong";
  return "Ready when you are";
}

export function LiveProof() {
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const previewRef = useRef<string | null>(null);
  const renderUrlsRef = useRef<string[]>([]);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("empty");
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [renders, setRenders] = useState<CompleteRenders | null>(null);
  const [renderedCount, setRenderedCount] = useState(0);
  const [selectedConcernId, setSelectedConcernId] = useState<ConcernId>("redness");
  const [selectedPreset, setSelectedPreset] = useState<CoveragePreset>("veil");

  const running = isRunningPhase(phase);
  const progress = phaseProgress(phase, renderedCount);
  const selectedConcern =
    analysis?.analysis.concerns.find((concern) => concern.id === selectedConcernId) ??
    analysis?.analysis.concerns[0];
  const concernOverlaySrc = selectedConcern?.maskDataUrls.find((source) =>
    source.startsWith("data:image/"),
  );

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      renderUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function clearRenderedProof() {
    renderUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    renderUrlsRef.current = [];
    setRenders(null);
    setAnalysis(null);
    setRenderedCount(0);
  }

  function chooseFile(nextFile: File) {
    const validationError = validateSourceFile(nextFile);
    if (validationError) {
      setErrorMessage(validationError);
      if (!file) setPhase("error");
      return;
    }

    runIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    clearRenderedProof();

    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const nextPreview = URL.createObjectURL(nextFile);
    previewRef.current = nextPreview;
    setPreviewUrl(nextPreview);
    setFile(nextFile);
    setSelectedConcernId("redness");
    setSelectedPreset("veil");
    setErrorMessage(null);
    setPhase("ready");
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const droppedFile = event.dataTransfer.files.item(0);
    if (droppedFile) chooseFile(droppedFile);
  }

  function handleDropzoneKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      inputRef.current?.click();
    }
  }

  function cancelRun() {
    if (!running) return;
    runIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    setRenderedCount(0);
    setErrorMessage(null);
    setPhase("cancelled");
  }

  async function runProof() {
    if (!file || running) return;

    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const provisionalUrls = new Set<string>();
    let committed = false;

    clearRenderedProof();
    setErrorMessage(null);
    setRenderedCount(0);
    setPhase("preparing");

    try {
      const uploadFile = await prepareUploadFile(file, controller.signal);
      if (runIdRef.current !== runId) return;

      setPhase("analyzing");
      const analysisForm = new FormData();
      analysisForm.append("image", uploadFile);
      DEFAULT_CONCERNS.forEach((concern) => analysisForm.append("concerns", concern));

      const analysisResponse = await fetch("/api/analyze", {
        method: "POST",
        body: analysisForm,
        cache: "no-store",
        signal: controller.signal,
      });
      if (!analysisResponse.ok) throw new Error(await readPublicError(analysisResponse));
      const analysisData = assertAnalyzeResponse(await analysisResponse.json());
      if (runIdRef.current !== runId) return;

      setPhase("rendering");
      let renderFailure: Error | null = null;
      const renderTasks = PRESET_ORDER.map(async (preset) => {
        try {
          const renderForm = new FormData();
          renderForm.append("image", uploadFile);
          renderForm.append("preset", preset);
          renderForm.append("shade", DEFAULT_MAKEUP_SHADE);
          renderForm.append("product", "foundation");

          const response = await fetch("/api/render", {
            method: "POST",
            body: renderForm,
            cache: "no-store",
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(await readPublicError(response));

          const blob = await response.blob();
          if (!blob.size || !blob.type.startsWith("image/")) {
            throw new Error(`We couldn’t create the ${COVERAGE_PRESETS[preset].label} look.`);
          }

          const url = URL.createObjectURL(blob);
          provisionalUrls.add(url);
          if (runIdRef.current === runId) setRenderedCount((count) => count + 1);
          return [preset, url] as const;
        } catch (error) {
          if (!isAbortError(error) && !renderFailure) {
            renderFailure = error instanceof Error ? error : new Error("One look couldn’t be created.");
            controller.abort();
          }
          throw error;
        }
      });
      const settledRenders = await Promise.allSettled(renderTasks);
      if (renderFailure) throw renderFailure;
      const rejectedRender = settledRenders.find(
        (entry): entry is PromiseRejectedResult => entry.status === "rejected",
      );
      if (rejectedRender) throw rejectedRender.reason;
      const renderEntries = settledRenders.map((entry) =>
        (entry as PromiseFulfilledResult<readonly [CoveragePreset, string]>).value,
      );

      if (runIdRef.current !== runId) return;
      const completedRenders = Object.fromEntries(renderEntries) as CompleteRenders;
      renderUrlsRef.current = [...provisionalUrls];
      setAnalysis(analysisData);
      setRenders(completedRenders);
      setSelectedConcernId(analysisData.analysis.concerns[0]?.id ?? "redness");
      setSelectedPreset("veil");
      setPhase("complete");
      committed = true;
    } catch (error) {
      if (runIdRef.current === runId) {
        if (isAbortError(error)) {
          setErrorMessage(null);
          setPhase("cancelled");
        } else {
          setErrorMessage(error instanceof Error ? error.message : "We couldn’t finish your comparison.");
          setPhase("error");
        }
      }
    } finally {
      if (!committed) provisionalUrls.forEach((url) => URL.revokeObjectURL(url));
      if (runIdRef.current === runId) controllerRef.current = null;
    }
  }

  const fileSummary = file ? `${file.name} · ${formatBytes(file.size)}` : "No portrait selected";

  return (
    <section className={styles.liveProof} id="live-proof" aria-labelledby="live-proof-title">
      <header className={styles.header}>
        <div className={styles.headingBlock}>
          <p className={styles.eyebrow}>
            <span aria-hidden="true" />
            Try it on now
          </p>
          <h2 id="live-proof-title">
            Your face. <em>Your proof.</em>
          </h2>
          <p className={styles.lede}>
            Add one front-facing portrait. Choose what you would like to soften, compare four
            coverage looks, and find the lightest one that still feels like you.
          </p>
        </div>
      </header>

      <ol className={styles.pipeline} aria-label="Your CoverKind journey">
        <li data-state={phase === "preparing" ? "active" : file ? "done" : "waiting"}>
          <span>01</span>
          <div>
            <strong>Choose</strong>
            <small>Add a clear portrait</small>
          </div>
          {file ? <Check size={15} aria-hidden="true" /> : <ImagePlus size={15} aria-hidden="true" />}
        </li>
        <li
          data-state={
            phase === "analyzing"
              ? "active"
              : analysis || phase === "rendering" || phase === "complete"
                ? "done"
                : "waiting"
          }
        >
          <span>02</span>
          <div>
            <strong>Focus</strong>
            <small>Choose what matters</small>
          </div>
          <ScanFace size={15} aria-hidden="true" />
        </li>
        <li data-state={phase === "rendering" ? "active" : phase === "complete" ? "done" : "waiting"}>
          <span>03</span>
          <div>
            <strong>Compare</strong>
            <small>Four coverage looks</small>
          </div>
          <Sparkles size={15} aria-hidden="true" />
        </li>
      </ol>

      {renders && analysis && phase === "complete" ? (
        <div className={styles.resultsGrid}>
          <aside className={styles.resultControls}>
            <div className={styles.resultStatus}>
              <span className={styles.statusGlyph} aria-hidden="true">
                <Check size={14} />
              </span>
              <div>
                <strong>Your looks are ready</strong>
                <small>{fileSummary}</small>
              </div>
            </div>

            {errorMessage ? (
              <div className={styles.errorNotice} role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            <div className={styles.controlGroup}>
              <div className={styles.groupHeading}>
                <span>01</span>
                <div>
                  <strong>Choose your focus</strong>
                  <small>What would you like to soften?</small>
                </div>
              </div>
              <div className={styles.concernList}>
                {analysis.analysis.concerns.map((concern) => {
                  const active = concern.id === selectedConcern?.id;
                  return (
                    <button
                      aria-pressed={active}
                      className={styles.concernButton}
                      data-active={active}
                      key={concern.id}
                      onClick={() => setSelectedConcernId(concern.id)}
                      type="button"
                    >
                      <span>{concern.label}</span>
                      <strong>{active ? "✓" : "+"}</strong>
                      <small>{concern.maskDataUrls.length ? "Tap to reveal" : "Compare looks"}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.controlGroup}>
              <div className={styles.groupHeading}>
                <span>02</span>
                <div>
                  <strong>Find your lightest match</strong>
                  <small>Turn coverage up one step at a time</small>
                </div>
              </div>
              <div className={styles.presetList} aria-label="Coverage look">
                {PRESET_ORDER.map((preset) => {
                  const definition = COVERAGE_PRESETS[preset];
                  const active = preset === selectedPreset;
                  return (
                    <button
                      aria-pressed={active}
                      data-active={active}
                      key={preset}
                      onClick={() => setSelectedPreset(preset)}
                      type="button"
                    >
                      <span>{definition.label}</span>
                      <i aria-hidden="true">
                        <b style={{ width: `${definition.coverage}%` }} />
                      </i>
                      <strong>{String(definition.coverage).padStart(2, "0")}</strong>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.lockedVariables}>
              <ShieldCheck size={16} aria-hidden="true" />
              <span>
                <strong>Natural texture stays</strong>
                No extra smoothing · no brightening · one shade
              </span>
            </div>

            <button className={styles.newPortraitButton} onClick={() => inputRef.current?.click()} type="button">
              <RotateCcw size={15} aria-hidden="true" />
              Use another portrait
            </button>
          </aside>

          <ChangeLens
            className={styles.liveLens}
            concernLabel={selectedConcern?.label ?? "selected signal"}
            concernOverlaySrc={concernOverlaySrc}
            controlAlt="Your portrait before coverage"
            controlSrc={renders.control}
            coverageLabel={COVERAGE_PRESETS[selectedPreset].label}
            resultAlt={`Your portrait wearing the ${COVERAGE_PRESETS[selectedPreset].label} look`}
            resultSrc={renders[selectedPreset]}
          />
        </div>
      ) : (
        <div className={styles.captureGrid}>
          <div className={styles.briefPanel}>
            <div className={styles.briefIndex}>TRY IT / 01</div>
            <h3>One portrait.<br />Four ways to wear less.</h3>
            <p>
              Start with an honest portrait. CoverKind reveals what you want to soften, then helps
              you stop at the lightest look that makes a difference.
            </p>
            <ul>
              <li><Check size={14} aria-hidden="true" /> Face forward in soft, even light</li>
              <li><Check size={14} aria-hidden="true" /> Keep beauty filters off</li>
              <li><Check size={14} aria-hidden="true" /> Use a clear photo under 10 MB</li>
            </ul>
            <div className={styles.variableLock}>
              <span>WHAT CHANGES</span>
              <strong>Coverage only</strong>
              <small>Bare → Veil → Balance → Full</small>
            </div>
          </div>

          <div className={styles.uploadPanel}>
            {!previewUrl ? (
              <div
                aria-label="Choose a portrait to run through CoverKind Proof"
                className={styles.dropzone}
                data-dragging={isDragging}
                onClick={() => inputRef.current?.click()}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleDrop}
                onKeyDown={handleDropzoneKeyDown}
                role="button"
                tabIndex={0}
              >
                <span className={styles.uploadGlyph} aria-hidden="true"><Upload size={24} /></span>
                <p>Drop your portrait here</p>
                <strong>or choose an image</strong>
                <small>JPEG · PNG · WEBP / MAX 10 MB</small>
                <span className={styles.dropCornerOne} aria-hidden="true" />
                <span className={styles.dropCornerTwo} aria-hidden="true" />
                <span className={styles.dropCornerThree} aria-hidden="true" />
                <span className={styles.dropCornerFour} aria-hidden="true" />
              </div>
            ) : (
              <div className={styles.previewCard}>
                <div className={styles.previewStage}>
                  <img alt="Selected portrait preview" src={previewUrl} />
                  <div className={styles.scanFrame} data-running={running} aria-hidden="true">
                    <i /><i /><i /><i />
                    <span />
                  </div>
                  <button
                    aria-label="Remove selected portrait"
                    className={styles.removeButton}
                    disabled={running}
                    onClick={() => {
                      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
                      previewRef.current = null;
                      setPreviewUrl(null);
                      setFile(null);
                      setErrorMessage(null);
                      setPhase("empty");
                    }}
                    type="button"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                  <span className={styles.previewLabel}>Your preview</span>
                </div>

                <div className={styles.previewMeta}>
                  <div>
                    <strong>{file?.name}</strong>
                    <small>{file ? formatBytes(file.size) : null}</small>
                  </div>
                  <button disabled={running} onClick={() => inputRef.current?.click()} type="button">
                    Replace
                  </button>
                </div>

                {(running || phase === "cancelled") ? (
                  <div className={styles.progressBlock} aria-live="polite">
                    <div className={styles.progressTopline}>
                      <span>
                        {running ? <LoaderCircle className={styles.spinner} size={15} aria-hidden="true" /> : null}
                        {phaseLabel(phase, renderedCount)}
                      </span>
                      <strong>{progress}%</strong>
                    </div>
                    <div
                      aria-label="Your look progress"
                      aria-valuemax={100}
                      aria-valuemin={0}
                      aria-valuenow={progress}
                      className={styles.progressTrack}
                      role="progressbar"
                    >
                      <span style={{ width: `${progress}%` }} />
                    </div>
                  </div>
                ) : null}

                {errorMessage ? (
                  <div className={styles.errorNotice} role="alert">
                    <AlertCircle size={16} aria-hidden="true" />
                    <span>{errorMessage}</span>
                  </div>
                ) : null}

                <div className={styles.runActions}>
                  <button
                    className={styles.runButton}
                    disabled={!file || running}
                    onClick={runProof}
                    type="button"
                  >
                    {phase === "error" || phase === "cancelled" ? "Try again" : "Create my four looks"}
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>
                  {running ? (
                    <button className={styles.cancelButton} onClick={cancelRun} type="button">
                      Cancel
                    </button>
                  ) : null}
                </div>
              </div>
            )}

            {errorMessage && !previewUrl ? (
              <div className={styles.errorNotice} role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            ) : null}
          </div>
        </div>
      )}

      <input
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className={styles.hiddenInput}
        onChange={(event) => {
          const selected = event.currentTarget.files?.item(0);
          if (selected) chooseFile(selected);
          event.currentTarget.value = "";
        }}
        ref={inputRef}
        type="file"
      />

      <footer className={styles.privacyNote}>
        <ShieldCheck size={17} aria-hidden="true" />
        <p>
          <strong>Your choice, your photo.</strong> Your portrait is used only to create this try-on.
          CoverKind does not save a copy. Cosmetic guidance only—not medical advice.
        </p>
      </footer>
    </section>
  );
}

export default LiveProof;
