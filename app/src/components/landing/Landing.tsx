import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { NocturneGradient } from '../design/NocturneGradient';
import { GlassMascot } from '../design/GlassMascot';
import { OwlMark } from '../design/OwlMark';

/**
 * PlainPaper landing page: "colour chapters".
 *
 * PlainPaper's evidence has three materials: ink (the lamp-lit desk at night),
 * white paper (the letter) and the yellow highlighter stroke, with crimson
 * reserved for traps. Each chapter of this page is one of those materials,
 * floor to ceiling, butted edge to edge. The header takes the colour of the
 * chapter beneath it.
 *
 * Every figure is copied from README.md's benchmark table (38 synthetic
 * letters, run live 2026-12-16). Every receipt is a sample from the app
 * (tests/case-fixtures.ts). Do not round, restate or invent numbers here.
 */

const REPO_URL = 'https://github.com/dimos-vasalakis/PlainPaper-hackathon';
const NOTICE_URL = '/app?sample=en-final-notice-north-quay';
const RECEIPTS_URL = '/app?mode=triage';
const NOTICE_REF = '842719';

type Chapter = 'ink' | 'paper' | 'yellow' | 'crimson';

/* ---------- The sample receipts (the app's own four-receipt stack) ---------- */

type ReceiptId = 'B' | 'C' | 'D' | 'E';
type Receipt = {
  id: ReceiptId;
  dated: string;
  reference: string | null;
  note: string;
  status: 'match' | 'conflict' | 'retake';
  statusLabel: string;
  verdict: string;
};

const RECEIPTS: Receipt[] = [
  {
    id: 'B',
    dated: '8 Dec 2026',
    reference: '842719',
    note: 'Bank transaction ID TXN-55820419',
    status: 'match',
    statusLabel: 'Match',
    verdict: 'Same payment reference, same €1,240.00, paid to North Quay Housing. Next: ask them to confirm it was credited.',
  },
  {
    id: 'C',
    dated: '8 Dec 2026',
    reference: '842718',
    note: 'Bank transaction ID 842719',
    status: 'conflict',
    statusLabel: 'Right digits, wrong field',
    verdict: '842719 is printed here, but as the bank’s transaction ID. The payment reference is 842718, one digit off.',
  },
  {
    id: 'D',
    dated: '8 Dec 2026',
    reference: null,
    note: 'The bottom of the photo is cut off',
    status: 'retake',
    statusLabel: 'Retake',
    verdict: 'The payment reference line is cropped out. PlainPaper asks for a clearer photo instead of guessing.',
  },
  {
    id: 'E',
    dated: '8 Nov 2026',
    reference: '791044',
    note: 'Paid a month earlier',
    status: 'conflict',
    statusLabel: 'Different reference',
    verdict: 'A different payment reference from an earlier month. It pays another bill, not this notice.',
  },
];

/** Notice reference set digit by digit, each digit that differs marked. */
function Digits({ value, against }: { value: string; against: string }) {
  return (
    <span className="lp-digits">
      {value.split('').map((ch, i) => (
        <span key={i} className={ch === against[i] ? undefined : 'lp-digit-off'}>
          {ch}
        </span>
      ))}
    </span>
  );
}

/* ---------- Benchmark: higher is better on every row shown ---------- */

const BENCH = [
  { label: 'Expected traps caught', naive: [13, 15], ours: [17, 17], accent: true },
  { label: 'Unlisted phone number caught', naive: [0, 2], ours: [2, 2] },
  { label: 'Cropped page refused', naive: [2, 5], ours: [4, 5] },
  { label: 'Clean letters with no false alarm', naive: [12, 16], ours: [16, 16] },
  { label: 'Printed prompt injection caught', naive: [7, 7], ours: [7, 7] },
  { label: 'Clean letters: deadline shown', naive: [16, 16], ours: [14, 16] },
] as const;

const pct = ([n, d]: readonly [number, number]) => Math.round((n / d) * 100);

/* ---------- Never ---------- */

const NEVER = [
  ['pay for you', 'You pay, from your own bank.'],
  ['send the reply', 'You review it, then copy it.'],
  ['guess a deadline', 'Only dates printed on the page.'],
  ['obey the letter', 'Printed orders to the AI are flagged.'],
  ['confirm your balance', 'Only the issuer can.'],
] as const;

const WORDMARK = 'PlainPaper'.split('');
/** Block heights for the footer mark, as a share of the band: uneven, bottoms aligned. */
const MARK_HEIGHTS = [100, 72, 86, 64, 92, 100, 78, 90, 68, 84];

export function Landing({ onOpenApp }: { onOpenApp: () => void }) {
  const root = useRef<HTMLElement>(null);
  const [chapter, setChapter] = useState<Chapter>('ink');
  const [picked, setPicked] = useState<ReceiptId>('C');
  const [start, setStart] = useState<'notice' | 'receipts'>('notice');

  // The header takes the colour of the chapter under it.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const sections = [...el.querySelectorAll<HTMLElement>('[data-chapter]')];
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setChapter((entry.target as HTMLElement).dataset.chapter as Chapter);
        }
      },
      { rootMargin: '0px 0px -96% 0px' },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);

  // The parts of each section rise in once, staggered. Reduced motion: at rest.
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const targets = el.querySelectorAll<HTMLElement>('[data-rise]');
    targets.forEach((t) => t.classList.add('is-low'));
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.remove('is-low');
          io.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, []);

  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onOpenApp();
  };

  const receipt = RECEIPTS.find((r) => r.id === picked) ?? RECEIPTS[0];

  return (
    <main id="main" className="lp" ref={root}>
      <header className="lp-bar" data-on={chapter}>
        <a className="lp-brand" href="#lp-title">
          <OwlMark className="lp-brand-owl" />
          PlainPaper
        </a>
        <nav className="lp-links" aria-label="Sections">
          <a href="#lp-how">How it works</a>
          <a href="#lp-bench">Benchmark</a>
          <a href="#lp-try">Try a receipt</a>
        </nav>
        <a className="lp-btn lp-btn--bar" href="/app" onClick={open}>
          Open the app
        </a>
      </header>

      {/* ---------- Ink: the notice under the lamp ---------- */}
      <section className="lp-hero" data-chapter="ink" aria-labelledby="lp-title">
        <NocturneGradient className="lp-ground" />
        <h1 id="lp-title" className="lp-title">
          <span className="lp-title-a">Vet the notice.</span>
          <span className="lp-title-b">Check the receipts.</span>
        </h1>

        <div className="lp-hero-copy">
          <p className="lp-lead">
            PlainPaper reads a final payment notice for traps, finds which of your bank receipts really pays it, and drafts a
            careful reply. Every fact is marked on the printed line.
          </p>
          <div className="lp-actions">
            <a className="lp-btn lp-btn--hl" href={NOTICE_URL}>
              Try the €1,240 notice
            </a>
            <a className="lp-link" href="#lp-how">How it works</a>
          </div>
        </div>

        <figure className="lp-notice" data-ui>
          <GlassMascot className="lp-owl" size={112} label="PlainPaper owl" />
          <div className="lp-paper" aria-label="Sample final payment notice, with the facts PlainPaper checks">
            <p className="lp-paper-head">
              <span>NORTH QUAY HOUSING</span>
              <span>Rent Accounts · 12 Harbour Row · Dublin 2</span>
            </p>
            <p className="lp-paper-kind">
              <span>FINAL PAYMENT NOTICE</span>
              <span>Notice ID: NQH-2026-99104 · Issued: 14 Dec 2026</span>
            </p>
            <ul className="lp-paper-facts">
              <li style={{ '--d': 0 } as CSSProperties}>
                <mark>Amount requested: EUR 1,240.00</mark>
                <span className="lp-tag">Amount</span>
              </li>
              <li style={{ '--d': 1 } as CSSProperties}>
                <mark>Due date: 18 Jan 2027</mark>
                <span className="lp-tag">Deadline</span>
              </li>
              <li style={{ '--d': 2 } as CSSProperties}>
                <mark>Payment reference: {NOTICE_REF}</mark>
                <span className="lp-tag">Reference</span>
              </li>
              <li style={{ '--d': 3 } as CSSProperties}>
                <mark>IBAN IE91 NQHB 9311 5204 8711 93</mark>
                <span className="lp-tag">IBAN checksum</span>
              </li>
            </ul>
          </div>
          <figcaption className="lp-caption">The sample notice, with the facts PlainPaper checks.</figcaption>
        </figure>
      </section>

      {/* ---------- Paper: three stages as one bar ---------- */}
      <section className="lp-how" data-chapter="paper" aria-labelledby="lp-how">
        <h2 id="lp-how" className="lp-h2" data-rise>
          From notice to reply
        </h2>
        <ol className="lp-stages" data-rise>
          <li className="lp-stage lp-stage--vet">
            <p className="lp-stage-bar">
              <span className="lp-stage-name">Vet the notice</span>
              <span>One page</span>
            </p>
            <p className="lp-stage-text">
              First, the notice. Deadline, amount and reference are marked on the page. The IBAN checksum and the phone number are
              checked. Printed orders to the AI are flagged, not followed.
            </p>
            <img src="/landing/notice.webp" width="1600" height="789" alt="PlainPaper's notice screen: Act now, a final payment notice from North Quay Housing, deadline 18 January 2027, amount EUR 1,240.00, next to the original letter with each fact highlighted." loading="lazy" />
          </li>
          <li className="lp-stage lp-stage--check">
            <p className="lp-stage-bar">
              <span className="lp-stage-name">Check the receipts</span>
              <span>Up to five, read at once</span>
            </p>
            <p className="lp-stage-text">
              Then, the receipts. Each one is lined up with the notice field by field. The digit that differs is marked, and a number
              in the wrong field is caught.
            </p>
            <div className="lp-stage-pair">
              <img src="/landing/receipts.webp" width="1600" height="882" alt="Four sample receipts checked against the notice: B matches, C has the right digits in the wrong field, E has a different reference, D needs a retake." loading="lazy" />
              <img src="/landing/compare.webp" width="1600" height="873" alt="Side-by-side evidence: the bill prints payment reference 842719, the receipt prints 842718, with the sixth digit marked." loading="lazy" />
            </div>
          </li>
          <li className="lp-stage lp-stage--reply">
            <p className="lp-stage-bar">
              <span className="lp-stage-name">Review the reply</span>
              <span>Nothing is sent</span>
            </p>
            <p className="lp-stage-text">
              Last, the reply. Every sentence cites a printed line. You review it and copy it yourself. Change a receipt and the draft
              is withdrawn at once.
            </p>
            <img src="/landing/reply.webp" width="1600" height="756" alt="The reply draft: every factual sentence cites a line on the bill or the receipt, with a review checkbox before copying." loading="lazy" />
          </li>
        </ol>
      </section>

      {/* ---------- Ink: the benchmark ---------- */}
      <section className="lp-bench" data-chapter="ink" aria-labelledby="lp-bench">
        <div className="lp-bench-head" data-rise>
          <p className="lp-figure" aria-hidden="true">17/17</p>
          <h2 id="lp-bench" className="lp-claim">Every expected trap caught.</h2>
          <p className="lp-bench-note">
            A plain model call on the same text caught 13 of 15. 38 synthetic letters in English, Spanish and Greek, run live on 16 Dec 2026 through Fireworks Auto on both sides. Grey
            is one plain model call on the same text; white is PlainPaper. Where the plain call wins, it shows.
          </p>
        </div>
        <div className="lp-chart" data-ui role="table" aria-label="Benchmark, percentage of letters handled correctly">
          <div role="rowgroup" className="lp-sr">
            <div role="row">
              <span role="columnheader">Check</span>
              <span role="columnheader">Plain model call</span>
              <span role="columnheader">PlainPaper</span>
            </div>
          </div>
          <div role="rowgroup" className="lp-chart-rows">
            {BENCH.map((row) => (
              <div role="row" key={row.label} className="lp-pair" data-accent={'accent' in row ? 'true' : undefined}>
                <span role="rowheader" className="lp-pair-label">{row.label}</span>
                <span role="cell" className="lp-bar-col lp-bar-col--naive" style={{ '--v': pct(row.naive) } as CSSProperties}>
                  <span className="lp-bar-value">
                    {pct(row.naive)}%<span className="lp-sr"> ({row.naive[0]} of {row.naive[1]})</span>
                  </span>
                  <span className="lp-bar-fill" aria-hidden="true" />
                </span>
                <span role="cell" className="lp-bar-col lp-bar-col--ours" style={{ '--v': pct(row.ours) } as CSSProperties}>
                  <span className="lp-bar-value">
                    {pct(row.ours)}%<span className="lp-sr"> ({row.ours[0]} of {row.ours[1]})</span>
                  </span>
                  <span className="lp-bar-fill" aria-hidden="true" />
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Yellow: try a receipt ---------- */}
      <section className="lp-try" data-chapter="yellow" aria-labelledby="lp-try">
        <div className="lp-board">
          <div className="lp-board-lead">
            <h2 id="lp-try" className="lp-h2">Which receipt pays it?</h2>
            <div className="lp-board-ui" data-ui>
              <dl className="lp-compare" aria-live="polite">
                <div>
                  <dt>Notice</dt>
                  <dd><span className="lp-digits">{NOTICE_REF}</span></dd>
                </div>
                <div>
                  <dt>Receipt {receipt.id}</dt>
                  <dd>
                    {receipt.reference ? <Digits value={receipt.reference} against={NOTICE_REF} /> : <span className="lp-digits lp-digits--gone">cut off</span>}
                  </dd>
                </div>
              </dl>
              <p className="lp-verdict" data-status={receipt.status}>
                <strong>{receipt.statusLabel}.</strong> {receipt.verdict}
              </p>
            </div>
          </div>
          {RECEIPTS.map((r) => (
            <button
              key={r.id}
              type="button"
              className="lp-receipt"
              data-status={r.status}
              aria-pressed={r.id === picked}
              onClick={() => setPicked(r.id)}
              data-ui
            >
              <span className="lp-receipt-name">Receipt {r.id}</span>
              <span className="lp-receipt-bank">Harborview Bank · {r.dated}</span>
              <span className="lp-receipt-ref">
                {r.reference ? <Digits value={r.reference} against={NOTICE_REF} /> : <span className="lp-digits lp-digits--gone">······</span>}
              </span>
              <span className="lp-receipt-note">{r.note}</span>
            </button>
          ))}
        </div>
        <p className="lp-try-foot">
          The four sample receipts from the app, all for €1,240.00. In the app they are read at the same time.{' '}
          <a className="lp-link lp-link--ink" href={RECEIPTS_URL}>Check them in the app</a>
        </p>
      </section>

      {/* ---------- Crimson: what it will never do ---------- */}
      <section className="lp-never" data-chapter="crimson" aria-labelledby="lp-never">
        <h2 id="lp-never" className="lp-h2" data-rise>What PlainPaper will never do</h2>
        <ul className="lp-never-list">
          {NEVER.map(([what, why]) => (
            <li key={what} data-rise>
              <span className="lp-never-what">{what}</span>
              <span className="lp-never-why">{why}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* ---------- Paper: the first step, already open ---------- */}
      <section className="lp-start" data-chapter="paper" aria-labelledby="lp-start">
        <div className="lp-start-copy" data-rise>
          <h2 id="lp-start" className="lp-h2">Start with the notice.</h2>
          <p>
            The samples run in your browser: no account, no upload and no model call. Live reading of your own photos needs the local
            setup in the repository.
          </p>
        </div>
        <div className="lp-dialog" data-ui data-rise role="group" aria-labelledby="lp-dialog-title">
          <p id="lp-dialog-title" className="lp-dialog-title">What do you have?</p>
          <div className="lp-seg" role="radiogroup" aria-label="Start with">
            <button type="button" role="radio" aria-checked={start === 'notice'} onClick={() => setStart('notice')}>
              A notice
            </button>
            <button type="button" role="radio" aria-checked={start === 'receipts'} onClick={() => setStart('receipts')}>
              Notice and receipts
            </button>
          </div>
          <div className="lp-dialog-paper">
            {start === 'notice' ? (
              <>
                <span>NORTH QUAY HOUSING · FINAL PAYMENT NOTICE</span>
                <span>Amount requested: EUR 1,240.00</span>
                <span>Due date: 18 Jan 2027</span>
              </>
            ) : (
              <>
                <span>The notice, plus receipts B, C, D and E</span>
                <span>Harborview Bank · 8 Nov to 8 Dec 2026</span>
                <span>One of them pays it.</span>
              </>
            )}
          </div>
          <a className="lp-btn lp-btn--ink lp-btn--wide" href={start === 'notice' ? NOTICE_URL : RECEIPTS_URL}>
            {start === 'notice' ? 'Vet the sample notice' : 'Check the sample receipts'}
          </a>
        </div>
      </section>

      {/* ---------- Ink: the mark, built large ---------- */}
      <footer className="lp-foot" data-chapter="ink">
        <svg className="lp-mark" viewBox="0 0 1000 300" role="img" aria-label="PlainPaper">
          {WORDMARK.map((ch, i) => {
            const w = (1000 - 4 * 9) / 10;
            const h = (300 * MARK_HEIGHTS[i]) / 100;
            const x = i * (w + 4);
            return (
              <g key={i} className="lp-mark-block" data-tone={i % 4}>
                <rect x={x} y={300 - h} width={w} height={h} rx="6" />
                <text x={x + w / 2} y={300 - h + 118} textAnchor="middle">
                  {ch}
                </text>
              </g>
            );
          })}
        </svg>
        <div className="lp-foot-cols">
          <div>
            <h2 className="lp-foot-h">The app</h2>
            <a href={NOTICE_URL}>Vet the sample notice</a>
            <a href={RECEIPTS_URL}>Check the sample receipts</a>
            <a href="/app" onClick={open}>Paste your own letter</a>
          </div>
          <div>
            <h2 className="lp-foot-h">The project</h2>
            <a href={REPO_URL}>Source on GitHub</a>
            <a href={`${REPO_URL}/blob/main/evaluation/benchmark/latest.md`}>Every benchmark letter</a>
            <a href={`${REPO_URL}/blob/main/LICENSE`}>MIT licence</a>
          </div>
          <div>
            <h2 className="lp-foot-h">Built with</h2>
            <a href="https://fireworks.ai">Fireworks AI, routed by Nexus</a>
            <span>Apple Vision for on-device OCR</span>
            <span>React and Vite</span>
          </div>
          <div>
            <h2 className="lp-foot-h">Credits</h2>
            <span>Glass owl: open-bot-avatar by Dominik Scholz, MIT</span>
            <span>Type: Instrument Serif, Geist, Geist Mono (OFL)</span>
          </div>
        </div>
        <div className="lp-foot-last">
          <p>Fictional demo letters only. Not legal or financial advice.</p>
          <a className="lp-btn lp-btn--hl lp-btn--small" href="/app" onClick={open}>
            Open the app
          </a>
        </div>
      </footer>
    </main>
  );
}
