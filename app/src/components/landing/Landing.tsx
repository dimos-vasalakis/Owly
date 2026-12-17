import { useEffect, useRef, type MouseEvent } from 'react';
import { EquinoxGradient } from '../design/EquinoxGradient';
import { GlassMascot } from '../design/GlassMascot';
import { OwlMark } from '../design/OwlMark';

/**
 * PlainPaper landing page.
 *
 * Layout: the Equinox dusk gradient as the ground; huge condensed white
 * uppercase lines (Bebas Neue) stepped across the page with glass mascots set
 * between the words; tiny bold mono labels (Space Mono) pinned to the corners
 * and edges. Below the hero: how it works, the benchmark against a naive LLM,
 * and a closing call to open the app.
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
      <EquinoxGradient className="lp-ground" />

      <section className="lp-hero" aria-labelledby="lp-title">
        <header className="lp-top">
          <p className="lp-label">Fireworks buildathon<br />Project PlainPaper</p>
          <p className="lp-label lp-top-mid">Vet the notice.<br />Check the receipt.</p>
          <a className="lp-cta" href="/app" onClick={open}>
            <OwlMark className="lp-cta-owl" /> Open PlainPaper <span aria-hidden="true">→</span>
          </a>
          <p className="lp-brand lp-label">
            <OwlMark className="lp-brand-mark" />
            <span>PlainPaper<br />/ Official paper checker</span>
          </p>
        </header>

        <GlassMascot className="lp-float lp-float--crown" size={120} />

        <h1 id="lp-title" className="lp-lines">
          <span className="lp-line lp-line--1">
            The owl reads
            <GlassMascot className="lp-inline lp-float" size={108} />
          </span>
          <span className="lp-line lp-line--2">
            The fine print
            <GlassMascot className="lp-inline lp-float lp-float--late" shape="receipt" size={96} />
          </span>
          <span className="lp-line lp-line--3">Before you pay</span>
        </h1>

        <p className="lp-label lp-cap lp-cap--a">One careful reader<br />Every fact sourced<br />No guessed deadlines</p>
        <p className="lp-label lp-cap lp-cap--b">PlainPaper reads<br />official letters<br />and receipts</p>
        <GlassMascot className="lp-float lp-float--side" size={84} />

        <p className="lp-label lp-edge lp-edge--l">Snap it</p>
        <p className="lp-label lp-edge lp-edge--r">It checks</p>

        <p className="lp-label lp-sub">Photo or paste / EN · ES · ΕΛ / Every fact linked to its line</p>

        <ul className="lp-pairs lp-label" aria-label="What PlainPaper does">
          <li>The owl<br />reads the<br />letter</li>
          <li>The checks<br />catch the<br />traps</li>
          <li aria-hidden="true" className="lp-slash">/</li>
          <li>The receipt<br />meets the<br />bill</li>
          <li>Nothing<br />sends without<br />your OK</li>
        </ul>

        <p className="lp-label lp-foot">38 letters benchmarked / 17 of 17 expected traps caught</p>
      </section>

      <section className="lp-section" aria-labelledby="lp-how" data-reveal>
        <p className="lp-label lp-kicker">How it works</p>
        <h2 id="lp-how" className="lp-h2">Three moves.<br />No guessing.</h2>
        <ol className="lp-steps">
          <li className="lp-step">
            <span className="lp-step-n" aria-hidden="true">01</span>
            <div>
              <h3>Snap or paste the letter</h3>
              <p>English, Spanish or Greek. A cropped or blurry page is refused, not guessed at.</p>
            </div>
          </li>
          <li className="lp-step">
            <span className="lp-step-n" aria-hidden="true">02</span>
            <div>
              <h3>The owl checks every fact</h3>
              <p>Deadlines must be printed on the page. IBANs get a checksum. Phone numbers are looked up in an official directory. Printed prompt injections are blocked and shown as a warning.</p>
            </div>
          </li>
          <li className="lp-step">
            <span className="lp-step-n" aria-hidden="true">03</span>
            <div>
              <h3>Line the receipt up with the bill</h3>
              <p>Printed details sit side by side. You approve the reply to the issuer. Change the evidence and the old reply is withdrawn at once.</p>
            </div>
          </li>
        </ol>
      </section>

      <section className="lp-section lp-section--versus" aria-labelledby="lp-vs" data-reveal>
        <p className="lp-label lp-kicker">Benchmark · 38 synthetic letters · EN ES ΕΛ</p>
        <h2 id="lp-vs" className="lp-h2">Naive LLM<br />vs PlainPaper</h2>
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
        <h2 id="lp-close" className="lp-h2 lp-h2--center">Hand the owl<br />your paperwork</h2>
        <a className="lp-cta lp-cta--big" href="/app" onClick={open}>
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
