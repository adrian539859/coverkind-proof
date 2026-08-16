import Image from "next/image";
import { ArrowDown, ArrowUpRight, ScanFace, ShieldCheck, Sparkles } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { CoverageStudio } from "@/components/CoverageStudio";
import { LiveProof } from "@/components/LiveProof";

const principles = [
  {
    number: "01",
    icon: ScanFace,
    title: "Choose what matters to you.",
    body: "Pick the area you want to soften first. CoverKind brings it into focus without judging the rest of your face.",
  },
  {
    number: "02",
    icon: Sparkles,
    title: "Try less before more.",
    body: "Veil, Balance, and Full use the same shade and finish. Only coverage changes, so you can spot your sweet spot instantly.",
  },
  {
    number: "03",
    icon: ShieldCheck,
    title: "See the choice clearly.",
    body: "Slide between looks, reveal what changed, and keep natural texture visible. The lightest look gets a fair chance to win.",
  },
];

export default function Home() {
  return (
    <main>
      <section className="hero" aria-labelledby="hero-title">
        <nav className="nav shell" aria-label="Primary navigation">
          <a className="brand-link" href="#top" aria-label="CoverKind Proof home">
            <BrandMark />
          </a>
          <div className="nav-status" aria-label="Demo status">
            <span className="status-pulse" aria-hidden="true" />
            Live beauty fitting room
          </div>
          <a className="nav-cta pressable" href="#studio">
            Find your lightest look
            <ArrowDown size={15} strokeWidth={1.8} aria-hidden="true" />
          </a>
        </nav>

        <div className="hero-grid shell" id="top">
          <div className="hero-copy">
            <p className="eyebrow reveal-item">A makeup fitting room with receipts</p>
            <h1 id="hero-title" className="display reveal-item reveal-delay-1">
              More proof.
              <span>Less cover-up.</span>
            </h1>
            <p className="hero-lede reveal-item reveal-delay-2">
              See four coverage looks side by side, reveal exactly what changed, and stop at the
              lightest one that still feels like you.
            </p>
            <div className="hero-actions reveal-item reveal-delay-3">
              <a className="button button-dark pressable" href="#studio">
                See Mina’s four looks
                <ArrowDown size={17} strokeWidth={1.8} aria-hidden="true" />
              </a>
              <a className="text-link" href="#method">
                Why it works
                <ArrowUpRight size={16} strokeWidth={1.8} aria-hidden="true" />
              </a>
              <a className="text-link" href="#live-proof">
                Try it on yourself
                <ArrowUpRight size={16} strokeWidth={1.8} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="hero-visual reveal-item reveal-delay-2" aria-label="Synthetic demo subject Mina">
            <div className="portrait-orbit" aria-hidden="true">
              <span>YOUR FOCUS</span>
              <span>NATURAL TEXTURE</span>
              <span>SEE THE CHANGE</span>
            </div>
            <figure className="hero-portrait">
              <Image
                src="/demo/mina-original-v2.webp"
                alt="Synthetic demo portrait of Mina with natural unretouched skin"
                fill
                sizes="(max-width: 760px) 86vw, 42vw"
                priority
              />
              <div className="face-scan" aria-hidden="true">
                <span className="scan-corner scan-corner-one" />
                <span className="scan-corner scan-corner-two" />
                <span className="scan-corner scan-corner-three" />
                <span className="scan-corner scan-corner-four" />
              </div>
              <figcaption>
                <span>Synthetic subject</span>
                <strong>Mina / bare face</strong>
              </figcaption>
            </figure>
            <div className="metric-float metric-float-top">
              <span className="micro-label">Mina’s focus</span>
              <strong>Redness</strong>
              <span className="metric-line" aria-hidden="true"><i /></span>
            </div>
            <div className="metric-float metric-float-bottom">
              <span className="metric-zero">00</span>
              <span>
                texture
                <br />
                stays
              </span>
            </div>
          </div>
        </div>

        <div className="proof-strip" aria-label="Core proof points">
          <span>Choose your focus</span>
          <span aria-hidden="true">✦</span>
          <span>Compare four looks</span>
          <span aria-hidden="true">✦</span>
          <span>Keep natural texture</span>
          <span aria-hidden="true">✦</span>
          <span>Find your lightest match</span>
        </div>
      </section>

      <section className="principles shell" aria-labelledby="principles-title">
        <div className="section-heading">
          <p className="eyebrow">The opposite of a makeover</p>
          <h2 id="principles-title">See the difference. Keep yourself.</h2>
        </div>
        <div className="principle-grid">
          {principles.map(({ number, icon: Icon, title, body }) => (
            <article className="principle-card" key={number}>
              <div className="principle-top">
                <span>{number}</span>
                <Icon size={21} strokeWidth={1.5} aria-hidden="true" />
              </div>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="studio" className="studio-section" aria-labelledby="studio-title">
        <div className="shell studio-heading">
          <p className="eyebrow eyebrow-inverse">Mina’s coverage story</p>
          <h2 id="studio-title">
            One face.
            <span>Four ways to wear less.</span>
          </h2>
          <p>
            Mina begins bare-faced with visible redness and natural texture. Watch coverage build
            one step at a time, then decide where enough is enough.
          </p>
        </div>
        <CoverageStudio />
      </section>

      <div className="live-section">
        <LiveProof />
      </div>

      <section className="method shell" id="method" aria-labelledby="method-title">
        <div className="method-intro">
          <p className="eyebrow">The CoverKind difference</p>
          <h2 id="method-title">The best result is not the heaviest. It is the first one that feels right.</h2>
        </div>
        <div className="method-copy">
          <p>
            Choose what you want to soften. Try four levels in the same shade and finish. Then drag
            between them to see what changed before CoverKind suggests the lightest convincing look.
          </p>
          <div className="method-formula" aria-label="How CoverKind works">
            <span>CHOOSE</span>
            <i aria-hidden="true" />
            <span>COMPARE</span>
            <i aria-hidden="true" />
            <span>REVEAL</span>
            <i aria-hidden="true" />
            <span>DECIDE</span>
          </div>
        </div>
      </section>

      <footer className="footer">
        <div className="shell footer-grid">
          <BrandMark inverse />
          <p>Created for the YouCam Skin AI &amp; Apparel VTO Hackathon.</p>
          <div className="footer-meta">
            <span>Cosmetic guidance, not diagnosis</span>
            <span>© 2026 CoverKind</span>
          </div>
        </div>
      </footer>
    </main>
  );
}
