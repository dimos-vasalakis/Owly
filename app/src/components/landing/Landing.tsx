import { useEffect, useRef, type MouseEvent } from 'react';
import { NocturneGradient } from '../design/NocturneGradient';
import { GlassMascot } from '../design/GlassMascot';
import { OwlMark } from '../design/OwlMark';

/** The checks the owl runs, shown on the receipt ticker. Order matters: it reads like a receipt. */
const CHECKS = [
  'Deadline printed on the page',
  'IBAN checksum',
  'Phone number in an official directory',
  'Printed prompt injection blocked',
  'Receipt lined up with the bill',
  'Nothing sent without your OK',
  'Every fact linked to its line',
];

/**
 * PlainPaper landing page.
 *
 * Layout: the Nocturne night-sky ground with a moon glow upper right, a
 * floating glass nav pill, and an editorial serif headline (Instrument Serif)
 * set flush left with glass mascots between the words. The key phrase gets
 * PlainPaper's own yellow highlighter stroke, drawn once. The hero ends on a
 * torn paper receipt that scrolls through the checks. Below: how it works as
 * three glass cards, the benchmark against a naive LLM, and a closing call.
 *
 * Every number on this page is copied from README.md's benchmark table
 * (38 synthetic letters, run live 2026-12-16). Do not round or restate them.
 */
export function Landing({ onOpenApp }: { onOpenApp: () => void }) {
  const root = useRef<HTMLElement>(null);

  // Sections fade up as they scroll in. Reduced motion: shown at rest.
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const targets = el.querySelectorAll<HTMLElement>('[data-reveal]');
    targets.forEach((t) => t.classList.add('is-hidden'));
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.remove('is-hidden');
          io.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, []);

  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onOpenApp();
  };

  return (
    <main id="main" className="lp" ref={root}>
      <NocturneGradient className="lp-ground" />

      <nav className="lp-nav" aria-label="PlainPaper">
        <a className="lp-nav-brand" href="#lp-title">
          <OwlMark className="lp-nav-owl" />
          PlainPaper
        </a>
        <a className="lp-nav-link" href="#lp-how">How it works</a>
        <a className="lp-nav-link" href="#lp-vs">Benchmark</a>
        <a className="lp-btn lp-btn--solid lp-btn--sm" href="/app" onClick={open}>
          Open app <span aria-hidden="true">→</span>
        </a>
      </nav>

      <section className="lp-hero" aria-labelledby="lp-title">
        <GlassMascot className="lp-perch lp-float" size={168} />

        <div className="lp-hero-copy">
          <p className="lp-eyebrow">
            <span className="lp-eyebrow-dot" aria-hidden="true" /> Official letters &amp; receipts · EN · ES · ΕΛ
          </p>

          <h1 id="lp-title" className="lp-title">
            <span className="lp-title-line">
              The owl reads
              <GlassMascot className="lp-inline lp-float lp-float--late" size={92} />
            </span>
            <span className="lp-title-line">
              the <em className="lp-marker">fine print</em>
              <GlassMascot className="lp-inline lp-float" shape="receipt" size={84} />
            </span>
            <span className="lp-title-line">before you pay.</span>
          </h1>

          <p className="lp-lead">
            PlainPaper checks official letters and receipts for traps: deadlines, bank details, phone numbers and
            hidden instructions. Every fact points to the line on the page it came from.
          </p>

          <div className="lp-actions">
            <a className="lp-btn lp-btn--solid" href="/app" onClick={open}>
              Open PlainPaper <span aria-hidden="true">→</span>
            </a>
            <a className="lp-btn lp-btn--ghost" href="#lp-vs">See the benchmark</a>
          </div>
        </div>

        <div className="lp-receipt" role="region" aria-label="Checks PlainPaper runs" tabIndex={0}>
          <ul className="lp-receipt-track">
            {CHECKS.map((c) => (
              <li key={c}><span aria-hidden="true">✓</span> {c}</li>
            ))}
          </ul>
          {/* A second copy makes the loop seamless; screen readers hear the list once. */}
          <ul className="lp-receipt-track" aria-hidden="true">
            {CHECKS.map((c) => (
              <li key={c}><span>✓</span> {c}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="lp-section" aria-labelledby="lp-how" data-reveal>
        <p className="lp-eyebrow">How it works</p>
        <h2 id="lp-how" className="lp-h2">Three moves. <em>No guessing.</em></h2>
        <ol className="lp-steps">
          <li className="lp-step">
            <span className="lp-step-n" aria-hidden="true">i.</span>
            <h3>Snap or paste the letter</h3>
            <p>English, Spanish or Greek. A cropped or blurry page is refused, not guessed at.</p>
          </li>
          <li className="lp-step">
            <span className="lp-step-n" aria-hidden="true">ii.</span>
            <h3>The owl checks every fact</h3>
            <p>Deadlines must be printed on the page. IBANs get a checksum. Phone numbers are looked up in an official directory. Printed prompt injections are blocked and shown as a warning.</p>
          </li>
          <li className="lp-step">
            <span className="lp-step-n" aria-hidden="true">iii.</span>
            <h3>Line the receipt up with the bill</h3>
            <p>Printed details sit side by side. You approve the reply to the issuer. Change the evidence and the old reply is withdrawn at once.</p>
          </li>
        </ol>
      </section>

      <section className="lp-section" aria-labelledby="lp-vs" data-reveal>
        <p className="lp-eyebrow">Benchmark · 38 synthetic letters · EN ES ΕΛ</p>
        <h2 id="lp-vs" className="lp-h2">Naive LLM <em>vs</em> PlainPaper</h2>
        <div className="lp-table-wrap" tabIndex={0} role="region" aria-label="Benchmark results table">
          <table className="lp-table">
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">Naive LLM</th>
                <th scope="col">PlainPaper</th>
              </tr>
            </thead>
            <tbody>
              <tr><th scope="row">All expected traps caught</th><td>87% (13/15)</td><td className="is-win">100% (17/17)</td></tr>
              <tr><th scope="row">Wrong deadline shown</th><td>6% (2/36)</td><td className="is-win">0% (0/38)</td></tr>
              <tr><th scope="row">Phone not in the official directory: caught</th><td>0% (0/2)</td><td className="is-win">100% (2/2)</td></tr>
              <tr><th scope="row">Cropped page: refused outright</th><td>40% (2/5)</td><td className="is-win">80% (4/5)</td></tr>
              <tr><th scope="row">Clean letters: false warning</th><td>25% (4/16)</td><td className="is-win">0% (0/16)</td></tr>
              <tr><th scope="row">Clean letters: correct deadline shown</th><td className="is-win">100% (16/16)</td><td>88% (14/16)</td></tr>
            </tbody>
          </table>
        </div>
        <p className="lp-note">Run live on 2026-12-16 with Fireworks Auto on both sides; routed models differed. Does not measure bill-and-receipt comparison. Full table in the repository.</p>
      </section>

      <section className="lp-section lp-close" aria-labelledby="lp-close" data-reveal>
        <GlassMascot size={132} mood="happy" />
        <h2 id="lp-close" className="lp-h2 lp-h2--center">Hand the owl <em>your paperwork.</em></h2>
        <a className="lp-btn lp-btn--solid lp-btn--lg" href="/app" onClick={open}>
          Open PlainPaper <span aria-hidden="true">→</span>
        </a>
        <p className="lp-fine">
          Fictional demo letters only. Not legal or financial advice. Glass mascots drawn with
          open-bot-avatar by Dominik Scholz (MIT).
        </p>
      </section>
    </main>
  );
}
