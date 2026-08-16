"use client";

import { useId, useMemo, useState, type CSSProperties } from "react";

import type { VisualAuditMetrics } from "@/lib/audit";

import styles from "./ChangeLens.module.css";

type DisplayMetrics = Pick<
  VisualAuditMetrics,
  "concernVisualChange" | "outsidePreservation" | "changeFocus"
> &
  Partial<Pick<VisualAuditMetrics, "concernMeanDeltaE" | "outsideMeanDeltaE">>;

export interface ChangeLensProps {
  controlSrc: string;
  resultSrc: string;
  concernOverlaySrc?: string;
  changeOverlaySrc?: string;
  controlAlt?: string;
  resultAlt?: string;
  concernLabel?: string;
  coverageLabel?: string;
  metrics?: DisplayMetrics;
  initialSplit?: number;
  className?: string;
}

interface MetricDefinition {
  label: string;
  value: number;
  suffix: string;
  description: string;
  tone: "acid" | "cyan" | "violet";
}

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value));

const rounded = (value: number): number =>
  Number.isFinite(value) ? Math.round(clamp(value, 0, 100)) : 0;

export function ChangeLens({
  controlSrc,
  resultSrc,
  concernOverlaySrc,
  changeOverlaySrc,
  controlAlt = "Portrait before coverage",
  resultAlt = "Portrait with the selected look",
  concernLabel = "selected focus",
  coverageLabel = "Light coverage",
  metrics,
  initialSplit = 52,
  className,
}: ChangeLensProps) {
  const stageId = `${useId()}-change-lens`;
  const [split, setSplit] = useState(() => clamp(initialSplit, 0, 100));
  const [showConcern, setShowConcern] = useState(false);
  const [showChange, setShowChange] = useState(false);

  const metricDefinitions = useMemo<MetricDefinition[]>(() => {
    if (!metrics) return [];

    return [
      {
        label: "Change in focus area",
        value: metrics.concernVisualChange,
        suffix: "/100",
        description: `How much changed around ${concernLabel}`,
        tone: "acid",
      },
      {
        label: "Natural look kept",
        value: metrics.outsidePreservation,
        suffix: "/100",
        description: "How much stayed true everywhere else",
        tone: "cyan",
      },
    ];
  }, [concernLabel, metrics]);

  const rootClassName = className ? `${styles.lens} ${className}` : styles.lens;

  return (
    <section className={rootClassName} aria-labelledby={`${stageId}-title`}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>
            <span aria-hidden="true" className={styles.liveDot} />
            Before &amp; after · {coverageLabel}
          </p>
          <h4 className={styles.title} id={`${stageId}-title`}>
            See both sides. Trust your eyes.
          </h4>
        </div>

        <div className={styles.toggles} aria-label="Comparison highlights">
          <button
            aria-controls={stageId}
            aria-pressed={showConcern}
            className={styles.toggle}
            data-active={showConcern}
            disabled={!concernOverlaySrc}
            onClick={() => setShowConcern((visible) => !visible)}
            type="button"
          >
            <span aria-hidden="true" className={`${styles.swatch} ${styles.concernSwatch}`} />
            My focus
          </button>
          <button
            aria-controls={stageId}
            aria-pressed={showChange}
            className={styles.toggle}
            data-active={showChange}
            disabled={!changeOverlaySrc}
            onClick={() => setShowChange((visible) => !visible)}
            type="button"
          >
            <span aria-hidden="true" className={`${styles.swatch} ${styles.changeSwatch}`} />
            What changed
          </button>
        </div>
      </header>

      <div className={styles.stage} id={stageId}>
        <img
          alt={resultAlt}
          className={styles.photo}
          decoding="async"
          draggable={false}
          src={resultSrc}
        />

        <div
          aria-hidden="true"
          className={styles.controlClip}
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        >
          <img
            alt=""
            className={styles.photo}
            decoding="async"
            draggable={false}
            src={controlSrc}
          />
        </div>

        {concernOverlaySrc ? (
          <img
            alt=""
            aria-hidden="true"
            className={`${styles.overlay} ${styles.concernOverlay}`}
            data-visible={showConcern}
            decoding="async"
            draggable={false}
            src={concernOverlaySrc}
          />
        ) : null}

        {changeOverlaySrc ? (
          <img
            alt=""
            aria-hidden="true"
            className={`${styles.overlay} ${styles.changeOverlay}`}
            data-visible={showChange}
            decoding="async"
            draggable={false}
            src={changeOverlaySrc}
          />
        ) : null}

        <div aria-hidden="true" className={styles.reticle} />
        <span className={`${styles.imageLabel} ${styles.controlLabel}`}>Before</span>
        <span className={`${styles.imageLabel} ${styles.resultLabel}`}>{coverageLabel}</span>

        <input
          aria-label="Reveal before and after"
          aria-valuetext={`${Math.round(split)} percent before, ${Math.round(100 - split)} percent after`}
          className={styles.range}
          max="100"
          min="0"
          onInput={(event) => setSplit(Number(event.currentTarget.value))}
          step="1"
          type="range"
          value={split}
        />

        <div aria-hidden="true" className={styles.splitReadout}>
          {Math.round(split)}
          <span>%</span>
        </div>
      </div>

      <div className={styles.stageCaption}>
        <span>Drag to reveal</span>
        <span className={styles.captionRule} aria-hidden="true" />
        <span>Arrow keys move the lens precisely</span>
      </div>

      {metricDefinitions.length > 0 ? (
        <div className={styles.metrics} aria-label="Look comparison">
          {metricDefinitions.map((metric) => (
            <article className={styles.metric} data-tone={metric.tone} key={metric.label}>
              <div className={styles.metricTopline}>
                <span>{metric.label}</span>
                <strong>
                  {rounded(metric.value)}
                  <small>{metric.suffix}</small>
                </strong>
              </div>
              <div aria-hidden="true" className={styles.meter}>
                <span
                  className={styles.meterFill}
                  style={{ "--score": `${rounded(metric.value) / 100}` } as CSSProperties}
                />
              </div>
              <p>{metric.description}</p>
            </article>
          ))}
        </div>
      ) : null}

      <footer className={styles.disclosure}>
        <span className={styles.disclosureMark} aria-hidden="true">
          i
        </span>
        <p>
          A visual comparison—not a promise of real-world wear or a measure of skin health.
        </p>
      </footer>
      <span className={styles.srOnly}>{controlAlt}</span>
    </section>
  );
}

export default ChangeLens;
