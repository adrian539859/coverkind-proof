"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Info,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  ReceiptText,
  ScanFace,
  ShieldCheck,
} from "lucide-react";
import { ChangeLens } from "@/components/ChangeLens";
import {
  coverKindDemo,
  DEFAULT_DEMO_ASSETS,
  type ConcernId,
  type CoverKindDemo,
  type CoverageId,
  type DemoAssets,
  type StudioStatus,
} from "@/data/demo";
import styles from "./CoverageStudio.module.css";

interface CoverageStudioProps {
  /** Replace Mina's example with a visitor's completed comparison. */
  demo?: CoverKindDemo;
  /** Image sources for each look. Missing looks fall back to the original portrait. */
  assets?: Partial<DemoAssets>;
  status?: StudioStatus;
  statusMessage?: string;
}

const STATUS_COPY: Record<StudioStatus, string> = {
  prepared: "Mina’s looks are ready",
  loading: "Creating four coverage looks",
  live: "Your looks are ready",
  error: "Mina’s looks are ready",
};

function buildReceiptText(
  demo: CoverKindDemo,
  concernLabel: string,
  coverageLabel: string,
) {
  return [
    `CoverKind Look Card ${demo.receiptId}`,
    `Subject: ${demo.subject.name} (${demo.subject.description})`,
    `Your focus: ${concernLabel}`,
    `Lightest match: ${coverageLabel}`,
    `Product: ${demo.product.name} / ${demo.product.shade}`,
    "Why it wins: visible where it matters, natural everywhere else",
    "Natural texture: kept",
    "A visual style comparison only; not medical advice.",
  ].join("\n");
}

export function CoverageStudio({
  demo = coverKindDemo,
  assets: assetOverrides,
  status = "prepared",
  statusMessage,
}: CoverageStudioProps) {
  const assets = useMemo(
    () => ({ ...DEFAULT_DEMO_ASSETS, ...assetOverrides }),
    [assetOverrides],
  );
  const [selectedConcernId, setSelectedConcernId] = useState<ConcernId>(demo.initialConcern);
  const [activeCoverageId, setActiveCoverageId] = useState<CoverageId>(demo.initialCoverage);
  const [overlay, setOverlay] = useState<"none" | "concern" | "change">("none");
  const [proofOpen, setProofOpen] = useState(true);
  const [receiptOpen, setReceiptOpen] = useState(true);
  const [maskFailed, setMaskFailed] = useState(false);
  const [changeFailed, setChangeFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const portraitStageRef = useRef<HTMLElement | null>(null);

  const selectedConcern =
    demo.concerns.find((concern) => concern.id === selectedConcernId) ?? demo.concerns[0];
  const activeLevel =
    demo.levels.find((level) => level.id === activeCoverageId) ?? demo.levels[0];
  const recommendedLevel =
    demo.levels.find((level) => level.id === selectedConcern.recommendation) ?? demo.levels[0];
  const metrics = selectedConcern.metrics[activeLevel.id];
  const activeQualifies =
    metrics.concernChange >= selectedConcern.preferredChange &&
    metrics.outsidePreservation >= selectedConcern.minimumPreservation;
  const isRecommended = activeLevel.id === recommendedLevel.id;
  const maskSource =
    selectedConcern.maskAsset ??
    (selectedConcern.id === "redness" ? assets.concern : undefined);
  const changeSource =
    activeLevel.id === "veil"
      ? assets.change
      : activeLevel.id === "balance"
        ? assets.changeBalance
        : activeLevel.id === "full"
          ? assets.changeFull
          : undefined;

  function revealPortrait(shouldReveal: boolean) {
    if (!shouldReveal) return;

    requestAnimationFrame(() => {
      const stage = portraitStageRef.current;
      if (!stage) return;

      const bounds = stage.getBoundingClientRect();
      const visibleHeight = Math.max(
        0,
        Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0),
      );
      const visibleRatio = visibleHeight / Math.min(bounds.height, window.innerHeight);

      if (visibleRatio >= 0.7) return;

      stage.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "center",
      });
    });
  }

  function chooseConcern(id: ConcernId, shouldReveal = false) {
    const concern = demo.concerns.find((item) => item.id === id);
    if (!concern) return;

    setSelectedConcernId(id);
    setActiveCoverageId(concern.recommendation);
    setOverlay("concern");
    setMaskFailed(false);
    setCopied(false);
    revealPortrait(shouldReveal);
  }

  function chooseCoverage(id: CoverageId, shouldReveal = false) {
    setActiveCoverageId(id);
    setCopied(false);
    revealPortrait(shouldReveal);
  }

  function toggleOverlay(next: "concern" | "change") {
    setOverlay((current) => (current === next ? "none" : next));
  }

  function fallBackToOriginal(event: React.SyntheticEvent<HTMLImageElement>) {
    const image = event.currentTarget;
    if (image.dataset.fallback === "true") return;
    image.dataset.fallback = "true";
    image.src = assets.original;
  }

  async function copyReceipt() {
    const receipt = buildReceiptText(
      demo,
      selectedConcern.label,
      recommendedLevel.label,
    );

    try {
      await navigator.clipboard.writeText(receipt);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={styles.studio}>
      <div className={styles.studioTopline}>
        <div>
          <span className={styles.stepIndex}>01</span>
          <div>
            <p>Choose Mina’s focus</p>
            <span>What would she like to soften first?</span>
          </div>
        </div>
        <div className={styles.pipelineStatus} data-status={status} role="status">
          {status === "loading" ? (
            <LoaderCircle className={styles.spinner} size={14} aria-hidden="true" />
          ) : (
            <span className={styles.statusDot} aria-hidden="true" />
          )}
          {statusMessage ?? STATUS_COPY[status]}
        </div>
      </div>

      <div className={styles.concernSelector} aria-label="Select a cosmetic concern">
        {demo.concerns.map((concern, index) => {
          const isSelected = concern.id === selectedConcern.id;
          return (
            <button
              className={styles.concernButton}
              data-selected={isSelected ? "true" : "false"}
              type="button"
              key={concern.id}
              aria-pressed={isSelected}
              onClick={() => chooseConcern(concern.id, true)}
            >
              <span>{concern.shortLabel}</span>
              <strong>{String(index + 1).padStart(2, "0")}</strong>
              <small>{concern.reading}</small>
            </button>
          );
        })}
      </div>

      <div className={styles.workspace}>
        <div className={styles.visualColumn}>
          <div className={styles.portraitShell}>
            <div className={styles.portraitMeta}>
              <div>
                <span className={styles.syntheticTag}>{demo.subject.description}</span>
                <strong>{demo.subject.name}</strong>
              </div>
              <span>{demo.subject.disclosure}</span>
            </div>

            <figure
              className={styles.portraitStage}
              aria-label={`${demo.subject.name} shown with ${activeLevel.label} coverage`}
              ref={portraitStageRef}
            >
              <div className={styles.imageStack}>
                {demo.levels.map((level) => (
                  <img
                    className={styles.portraitImage}
                    data-active={level.id === activeLevel.id ? "true" : "false"}
                    src={assets[level.assetKey]}
                    alt={
                      level.id === activeLevel.id
                        ? `${demo.subject.name}, a synthetic subject, wearing the ${level.label} look`
                        : ""
                    }
                    aria-hidden={level.id !== activeLevel.id}
                    key={level.id}
                    onError={fallBackToOriginal}
                  />
                ))}

                {overlay === "concern" && maskSource && !maskFailed ? (
                  <img
                    className={styles.mapAsset}
                    src={maskSource}
                    alt=""
                    aria-hidden="true"
                    onError={() => setMaskFailed(true)}
                  />
                ) : null}

                {overlay === "concern" && (!maskSource || maskFailed) ? (
                  <div
                    className={styles.fallbackMap}
                    data-concern={selectedConcern.id}
                    aria-hidden="true"
                  >
                    {Array.from({ length: 8 }, (_, index) => (
                      <i key={index} />
                    ))}
                  </div>
                ) : null}

                {overlay === "change" && changeSource && !changeFailed ? (
                  <img
                    className={styles.changeAsset}
                    src={changeSource}
                    alt=""
                    aria-hidden="true"
                    onError={() => setChangeFailed(true)}
                  />
                ) : null}

                {overlay === "change" && (!changeSource || changeFailed) ? (
                  <div className={styles.fallbackChange} aria-hidden="true">
                    {Array.from({ length: 7 }, (_, index) => (
                      <i key={index} />
                    ))}
                  </div>
                ) : null}
              </div>

              <div className={styles.stageTools} aria-label="Portrait overlays">
                <button
                  type="button"
                  aria-pressed={overlay === "concern"}
                  data-active={overlay === "concern" ? "true" : "false"}
                  onClick={() => toggleOverlay("concern")}
                >
                  {overlay === "concern" ? <Eye size={14} /> : <EyeOff size={14} />}
                  Show focus
                </button>
                <button
                  type="button"
                  aria-pressed={overlay === "change"}
                  data-active={overlay === "change" ? "true" : "false"}
                  onClick={() => toggleOverlay("change")}
                >
                  <Layers3 size={14} />
                  Show change
                </button>
              </div>

              <div
                className={styles.mapLegend}
                data-visible={overlay !== "none" ? "true" : "false"}
                aria-hidden={overlay === "none"}
              >
                <span className={styles.legendSwatch} data-layer={overlay} aria-hidden="true" />
                <span>
                  {overlay === "change" ? "See what changed between looks" : selectedConcern.mapNote}
                </span>
              </div>

              <figcaption className={styles.stageCaption}>
                <div>
                  <span>{activeLevel.eyebrow}</span>
                  <strong>{activeLevel.label}</strong>
                </div>
                <div>
                  <strong>{String(activeLevel.coverage).padStart(2, "0")}</strong>
                  <span>coverage</span>
                </div>
              </figcaption>

              {status === "loading" ? (
                <div className={styles.stateCurtain} aria-live="polite">
                  <LoaderCircle className={styles.spinner} size={26} aria-hidden="true" />
                  <strong>Creating four coverage looks</strong>
                  <span>Your shade and finish stay the same from start to finish.</span>
                </div>
              ) : null}
            </figure>

            <div className={styles.coverageHeader}>
              <div>
                <span className={styles.stepIndex}>02</span>
                <div>
                  <p>Find the lightest match</p>
                  <span>Turn coverage up one step at a time.</span>
                </div>
              </div>
              <span className={styles.productLock}>
                <LockKeyhole size={13} aria-hidden="true" />
                {demo.product.shade} / {demo.product.finish}
              </span>
            </div>

            <div className={styles.coverageTabs} aria-label="Choose a coverage look">
              {demo.levels.map((level, index) => {
                const isActive = activeLevel.id === level.id;
                const isRecommendation = recommendedLevel.id === level.id;
                return (
                  <button
                    className={styles.coverageTab}
                    data-active={isActive ? "true" : "false"}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => chooseCoverage(level.id, true)}
                    key={level.id}
                  >
                    <span className={styles.tabIndex}>{String(index).padStart(2, "0")}</span>
                    <strong>{level.label}</strong>
                    <span>{level.coverage}% coverage</span>
                    {isRecommendation ? <small>Lightest match</small> : <small>&nbsp;</small>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <aside className={styles.proofRail} aria-label="Coverage evidence">
          <section className={styles.recommendation}>
            <div className={styles.recommendationTop}>
              <span>Your best starting point</span>
              <BadgeCheck size={21} strokeWidth={1.6} aria-hidden="true" />
            </div>
            <p className={styles.decisionKicker}>The lightest convincing look</p>
            <h3>Start with <em>{recommendedLevel.label}.</em></h3>
            <p className={styles.decisionCopy}>
              It creates a visible difference where Mina wants it while keeping more of her natural
              look than the heavier choices.
            </p>
            <div className={styles.boundaryRow}>
              <span>Visible where it matters</span>
              <span>Natural everywhere else</span>
            </div>

            {isRecommended ? (
              <div className={styles.viewingRecommendation}>
                <Check size={15} aria-hidden="true" />
                You are viewing Mina’s lightest match
              </div>
            ) : (
              <button
                className={styles.recommendationButton}
                type="button"
                onClick={() => chooseCoverage(recommendedLevel.id, true)}
              >
                Return to {recommendedLevel.label}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </section>

          <div className={styles.activeVerdict} data-pass={activeQualifies ? "true" : "false"}>
            {activeQualifies ? <Check size={15} /> : <Info size={15} />}
            <span>
              <strong>{activeLevel.label}</strong>{" "}
              {activeQualifies
                ? "delivers visible change while keeping her natural look."
                : "is not Mina’s lightest balanced choice."}
            </span>
          </div>

          <section className={styles.zeroProof}>
            <button
              className={styles.proofToggle}
              type="button"
              aria-expanded={proofOpen}
              aria-controls="zero-smooth-proof"
              onClick={() => setProofOpen((open) => !open)}
            >
              <span className={styles.proofIcon}>
                <ShieldCheck size={18} aria-hidden="true" />
              </span>
              <span>
                <strong>Natural Texture Promise</strong>
                <small>What CoverKind leaves alone</small>
              </span>
              {proofOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
            </button>
            <div
              className={styles.proofBody}
              id="zero-smooth-proof"
              data-open={proofOpen ? "true" : "false"}
            >
              <div>
                <span>Extra smoothing</span>
                <strong>Off</strong>
                <i aria-hidden="true" />
                <Check size={14} aria-hidden="true" />
              </div>
              <div>
                <span>Extra brightening</span>
                <strong>Off</strong>
                <i aria-hidden="true" />
                <Check size={14} aria-hidden="true" />
              </div>
              <p>
                Both stay off, so this comparison is about coverage—not a filtered version of Mina.
              </p>
            </div>
          </section>

        </aside>
      </div>

      <section className={styles.lensBlock} aria-labelledby="prepared-change-lens-title">
        <div className={styles.lensIntro}>
          <span className={styles.stepIndex}>03</span>
          <div>
            <p>Look closer</p>
            <h3 id="prepared-change-lens-title">Drag the line. See the difference.</h3>
          </div>
          <p>
            Slide between Mina’s bare face and {activeLevel.label}. Turn her focus or the visible
            change on and off to compare with your own eyes.
          </p>
        </div>
        <ChangeLens
          controlSrc={assets.control}
          resultSrc={assets[activeLevel.assetKey]}
          concernOverlaySrc={maskSource}
          changeOverlaySrc={changeSource}
          concernLabel={selectedConcern.shortLabel.toLowerCase()}
          coverageLabel={activeLevel.label}
        />
      </section>

      <section className={styles.receipt} aria-labelledby="receipt-title">
        <button
          className={styles.receiptHeader}
          type="button"
          onClick={() => setReceiptOpen((open) => !open)}
          aria-expanded={receiptOpen}
          aria-controls="decision-receipt-body"
        >
          <span className={styles.receiptIcon}>
            <ReceiptText size={20} aria-hidden="true" />
          </span>
          <span>
            <small>04 / Your look card</small>
            <strong id="receipt-title">A simple answer you can see for yourself.</strong>
          </span>
          <span className={styles.receiptAction}>
            {receiptOpen ? "Close" : "Inspect"}
            {receiptOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
          </span>
        </button>

        <div
          className={styles.receiptBody}
          id="decision-receipt-body"
          data-open={receiptOpen ? "true" : "false"}
        >
          <div className={styles.receiptGrid}>
            <div>
              <span>Look ID</span>
              <strong>{demo.receiptId}</strong>
              <small>Mina’s result</small>
            </div>
            <div>
              <span>Mina’s focus</span>
              <strong>{selectedConcern.shortLabel}</strong>
              <small>Her chosen starting point</small>
            </div>
            <div>
              <span>Lightest match</span>
              <strong>{recommendedLevel.label}</strong>
              <small>{recommendedLevel.coverage}% coverage</small>
            </div>
            <div>
              <span>The look</span>
              <strong>{demo.product.name}</strong>
              <small>{demo.product.shade} · {demo.product.finish}</small>
            </div>
            <div>
              <span>Why it wins</span>
              <strong>Visible + natural</strong>
              <small>Enough change without overdoing it</small>
            </div>
            <div>
              <span>Natural texture</span>
              <strong>Kept</strong>
              <small>No added smoothing or brightening</small>
            </div>
          </div>

          <div className={styles.receiptConclusion}>
            <div className={styles.receiptStamp}>
              <ScanFace size={19} aria-hidden="true" />
              <span>
                <small>CoverKind pick</small>
                <strong>LIGHTEST MATCH</strong>
              </span>
            </div>
            <p>
              <strong>{recommendedLevel.label}</strong> is the first look with a visible difference
              that still keeps Mina looking like Mina. More coverage is available, but more is not
              automatically better.
            </p>
            <button className={styles.copyButton} type="button" onClick={copyReceipt}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? "Copied" : "Copy look card"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default CoverageStudio;
