import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { DaylightSky } from '../design/DaylightSky';
import { OwlMascot } from '../design/OwlMascot';
import { OwlMark } from '../design/OwlMark';
import { BorderBeam } from '../ui/BorderBeam';
import { InfiniteRibbon } from '../ui/InfiniteRibbon';
import { MechanicalOdometer } from '../ui/MechanicalOdometer';
import { Barcode, ReceiptPrinter } from '../ui/ReceiptPrinter';
import { TextDecode } from '../ui/TextDecode';
import { cn } from '../../lib/cn';

/**
 * PlainPaper landing page: "Daylight Owl".
 *
 * A morning sky, a white owl, and white paper. The hero is the editorial
 * serif headline with the owl beside the words and the highlighter drawn
 * across "fine print", over a white app window showing the sample notice.
 * Then: how it works, the benchmark, a receipt you can test, what it will
 * never do.
 *
 * Every figure is copied from README.md's benchmark table (38 synthetic
 * letters, run live 2026-12-16). Every receipt is a sample from the app
 * (tests/case-fixtures.ts). Do not round, restate or invent numbers here.
 */

const REPO_URL = 'https://github.com/dimos-vasalakis/PlainPaper-hackathon';
const NOTICE_URL = '/app?sample=en-final-notice-north-quay';
const RECEIPTS_URL = '/app?mode=triage';
const NOTICE_REF = '842719';

const CHECKS = [
  'Deadline printed on the page',
  'IBAN checksum',
  'Phone number in an official directory',
  'Printed prompt injection flagged',
  'Receipt lined up with the notice',
  'Nothing sent without your OK',
  'Every fact linked to its line',
];

/* ---------- The sample receipts (the app's own four-receipt stack) ---------- */

type ReceiptId = 'B' | 'C' | 'D' | 'E';
type Receipt = {
  id: ReceiptId;
  dated: string;
  reference: string | null;
  txn: string;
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
    txn: 'TXN-55820419',
    note: 'Same reference',
    status: 'match',
    statusLabel: 'Match',
    verdict: 'Same payment reference, same €1,240.00, paid to North Quay Housing. Next: ask them to confirm it was credited.',
  },
  {
    id: 'C',
    dated: '8 Dec 2026',
    reference: '842718',
    txn: '842719',
    note: 'Right digits, wrong field',
    status: 'conflict',
    statusLabel: 'Right digits, wrong field',
    verdict: '842719 is printed here, but as the bank’s transaction ID. The payment reference is 842718, one digit off.',
  },
  {
    id: 'D',
    dated: '8 Dec 2026',
    reference: null,
    txn: '—',
    note: 'Bottom cut off',
    status: 'retake',
    statusLabel: 'Retake',
    verdict: 'The payment reference line is cropped out. PlainPaper asks for a clearer photo instead of guessing.',
  },
  {
    id: 'E',
    dated: '8 Nov 2026',
    reference: '791044',
    txn: 'TXN-55107733',
    note: 'A month earlier',
    status: 'conflict',
    statusLabel: 'Different reference',
    verdict: 'A different payment reference from an earlier month. It pays another bill, not this notice.',
  },
];

/* ---------- Benchmark: higher is better on every row shown ---------- */

const BENCH = [
  { label: 'Expected traps caught', naive: [13, 15], ours: [17, 17] },
  { label: 'Unlisted phone number caught', naive: [0, 2], ours: [2, 2] },
  { label: 'Cropped page refused', naive: [2, 5], ours: [4, 5] },
  { label: 'Clean letters with no false alarm', naive: [12, 16], ours: [16, 16] },
  { label: 'Printed prompt injection caught', naive: [7, 7], ours: [7, 7] },
  { label: 'Clean letters: deadline shown', naive: [16, 16], ours: [14, 16] },
] as const;

const pct = ([n, d]: readonly [number, number]) => Math.round((n / d) * 100);

/* ---------- Receipt benchmark: evaluation/cases/latest.md (post-fix live run, 17 Dec 2026) ---------- */

const CASE_BENCH = [
  { label: 'Wrong receipt approved', hint: 'lower is better', ours: '0/16', rules: '3/16', prompt: '1/16' },
  { label: 'Right receipt found', hint: 'higher is better', ours: '7/8', rules: '2/8', prompt: '1/8' },
  { label: 'Safe refusal when it doesn’t pay', hint: 'higher is better', ours: '16/16', rules: '13/16', prompt: '9/16' },
] as const;

const NEVER = [
  ['Pay for you', 'You pay, from your own bank.'],
  ['Send the reply', 'You review it, then copy it.'],
  ['Guess a deadline', 'Only dates printed on the page.'],
  ['Obey the letter', 'Printed orders to the AI are flagged.'],
  ['Confirm your balance', 'Only the issuer can.'],
] as const;

/* ---------- Small parts ---------- */

const ease = [0.23, 1, 0.32, 1] as const;

/** Rises into place once: on load when `now`, otherwise when scrolled into view. */
function Rise({ children, delay = 0, className, now = false }: { children: ReactNode; delay?: number; className?: string; now?: boolean }) {
  const reduced = useReducedMotion();
  const shown = { opacity: 1, y: 0, filter: 'blur(0px)' };
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 24, filter: 'blur(6px)' }}
      animate={now ? shown : undefined}
      whileInView={now ? undefined : shown}
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ duration: 0.7, ease, delay: delay * 0.6 }}
    >
      {children}
    </motion.div>
  );
}

/** Notice reference set digit by digit, each digit that differs marked. */
function Digits({ value, against, decode }: { value: string; against: string; decode?: string | number }) {
  if (decode !== undefined) {
    return (
      <span className="inline-flex font-mono tracking-[0.08em]">
        {value.split('').map((ch, i) => (
          <span key={i} className={ch === against[i] ? undefined : 'digit-off'}>
            <TextDecode replayKey={decode} duration={500 + i * 110}>
              {ch}
            </TextDecode>
          </span>
        ))}
      </span>
    );
  }
  return (
    <span className="inline-flex font-mono tracking-[0.08em]">
      {value.split('').map((ch, i) => (
        <span key={i} className={ch === against[i] ? undefined : 'digit-off'}>
          {ch}
        </span>
      ))}
    </span>
  );
}

/** Section frame: hairline sides and dots on the corners. */
function Frame({ children, className, tone = 'white' }: { children: ReactNode; className?: string; tone?: 'white' | 'marble' }) {
  return (
    <div className={cn('relative border-b border-ink/10', tone === 'marble' ? 'bg-[#f7f9fc]' : 'bg-white')}>
      <div className={cn('frame relative mx-auto max-w-[78rem] border-x border-ink/10', className)}>{children}</div>
    </div>
  );
}

function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('font-mono text-[0.75rem] font-medium tracking-[0.18em] text-ink-3 uppercase', className)}>{children}</p>;
}

/* ---------- Page ---------- */

export function Landing({ onOpenApp }: { onOpenApp: () => void }) {
  const [picked, setPicked] = useState<ReceiptId>('C');
  const receipt = RECEIPTS.find((r) => r.id === picked) ?? RECEIPTS[0];

  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onOpenApp();
  };

  return (
    <main id="main" className="lp min-h-dvh overflow-x-clip bg-white font-sans text-ink">
      {/* ---------- Nav: one white glass pill ---------- */}
      <nav
        aria-label="PlainPaper"
        className="fixed top-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-white/75 p-1.5 pl-4 shadow-[0_0_0_1px_rgba(13,22,38,0.07),0_12px_32px_-12px_rgba(31,63,112,0.35)] backdrop-blur-xl"
      >
        <a href="#lp-title" className="mr-2 flex items-center gap-2 text-[1.0625rem] font-semibold tracking-[-0.01em] text-ink no-underline">
          <OwlMark className="size-5 text-ink [--owl-eye:#ffffff]" />
          PlainPaper
        </a>
        <a href="#lp-how" className="nav-link hidden md:inline-flex">
          How it works
        </a>
        <a href="#lp-bench" className="nav-link hidden sm:inline-flex">
          Benchmark
        </a>
        <a href="/app" onClick={open} className="btn-ink ml-1 h-9 px-4 text-[0.875rem]">
          Open app <span aria-hidden="true">→</span>
        </a>
      </nav>

      {/* ---------- Hero: the sky, the owl, the notice ---------- */}
      <section aria-labelledby="lp-title" className="relative isolate overflow-hidden pt-28 pb-0 sm:pt-32">
        <DaylightSky className="absolute! inset-0 -z-10" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-64 bg-gradient-to-b from-transparent to-white" />

        <div className="mx-auto flex max-w-[78rem] flex-col items-center px-5 text-center">
          <h1 id="lp-title" className="font-display text-[clamp(3.1rem,1.2rem+7.4vw,7.6rem)] leading-[0.94] font-normal tracking-[-0.025em] text-balance">
            <span className="block">
              The owl reads
              <OwlMascot className="hero-inline ml-[0.12em] align-[-0.06em]" size={96} />
            </span>
            <span className="block">
              the{' '}
              <em className="marker relative inline-block px-[0.08em] italic">
                <span className="relative z-10">fine print</span>
              </em>
            </span>
            <span className="block">before you pay.</span>
          </h1>

          <Rise now delay={0.15} className="mt-7 max-w-[38rem]">
            <p className="text-[1.1875rem] leading-[1.55] text-ink-2">
              PlainPaper reads a final payment notice for traps, finds which of your bank receipts really pays it, and drafts a careful
              reply. Every fact is marked on the printed line.
            </p>
          </Rise>

          <Rise now delay={0.25} className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a href={NOTICE_URL} className="btn-ink h-12 px-6 text-[1rem]">
              Try the €1,240 notice <span aria-hidden="true">→</span>
            </a>
            <a href="#lp-bench" className="btn-white h-12 px-6 text-[1rem]">
              See the benchmark
            </a>
          </Rise>
        </div>

        {/* The product window, with the owl perched on it */}
        <Rise now delay={0.35} className="relative mx-auto mt-16 max-w-[68rem] px-4 sm:px-6">
          <OwlMascot className="perch perch--window absolute -top-[5.25rem] right-[8%] z-20 sm:right-[12%]" size={132} label="PlainPaper owl" />
          <BorderBeam radius={22} className="shadow-[0_40px_100px_-40px_rgba(31,63,112,0.55)]">
            <figure className="m-0 overflow-hidden rounded-[22px] bg-white shadow-[0_0_0_1px_rgba(13,22,38,0.08)]" aria-label="PlainPaper checking the sample notice">
              <div className="flex items-center gap-3 border-b border-ink/8 bg-[#f7f9fc] px-4 py-3">
                <span className="flex gap-1.5" aria-hidden="true">
                  <span className="size-3 rounded-full bg-[#ff5f57]" />
                  <span className="size-3 rounded-full bg-[#febc2e]" />
                  <span className="size-3 rounded-full bg-[#28c840]" />
                </span>
                <span className="mx-auto flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[0.8125rem] whitespace-nowrap text-ink-3 shadow-[0_0_0_1px_rgba(13,22,38,0.06)]">
                  <OwlMark className="size-3.5 text-ink [--owl-eye:#ffffff]" /> PlainPaper<span className="hidden sm:inline"> · Vet the notice</span>
                </span>
                <span className="w-[54px]" aria-hidden="true" />
              </div>
              <div className="grid text-left md:grid-cols-[1fr_1.15fr]">
                {/* Verdict */}
                <div className="flex flex-col gap-5 border-ink/8 p-6 sm:p-8 md:border-r">
                  <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#fff8e6] px-3 py-1 text-[0.8125rem] font-semibold text-[#8a5300] shadow-[inset_0_0_0_1px_#f1dca6]">
                    <span className="size-1.5 rounded-full bg-[#e0a800]" aria-hidden="true" /> Act before 18 Jan 2027
                  </span>
                  <p className="font-display text-[2.5rem] leading-[1.02] tracking-[-0.015em]">
                    Pay <span className="mono-num">€1,240.00</span> or show it’s already paid.
                  </p>
                  <dl className="grid gap-2.5 text-[0.9375rem]">
                    {[
                      ['Amount', 'EUR 1,240.00'],
                      ['Deadline', '18 Jan 2027'],
                      ['Reference', NOTICE_REF],
                    ].map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between gap-4 rounded-xl bg-[#f7f9fc] px-3.5 py-2.5 shadow-[inset_0_0_0_1px_rgba(13,22,38,0.05)]">
                        <dt className="text-ink-3">{k}</dt>
                        <dd className="m-0 font-mono font-medium">
                          <TextDecode duration={1100}>{v}</TextDecode>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <ul className="grid gap-1.5 text-[0.9375rem] text-ink-2">
                    <li className="flex items-center gap-2">
                      <Tick /> IBAN checksum passes
                    </li>
                    <li className="flex items-center gap-2">
                      <Tick /> No printed orders to the AI
                    </li>
                  </ul>
                </div>
                {/* The paper */}
                <div className="bg-[#eef2f7] p-4 sm:p-7">
                  <div className="paper-sheet rounded-[6px] bg-white p-6 font-paper text-[1.0625rem] leading-[1.5] text-[#1c2433] sm:p-8">
                    <p className="flex flex-col">
                      <span className="tracking-[0.06em]">NORTH QUAY HOUSING</span>
                      <span className="text-[0.9375rem] text-[#586273]">Rent Accounts · 12 Harbour Row · Dublin 2</span>
                    </p>
                    <p className="mt-5 flex flex-col">
                      <span className="tracking-[0.06em]">FINAL PAYMENT NOTICE</span>
                      <span className="text-[0.9375rem] text-[#586273]">Notice ID: NQH-2026-99104 · Issued: 14 Dec 2026</span>
                    </p>
                    <ul className="mt-5 grid gap-2">
                      {[
                        ['Amount requested: EUR 1,240.00', 'Amount'],
                        ['Due date: 18 Jan 2027', 'Deadline'],
                        [`Payment reference: ${NOTICE_REF}`, 'Reference'],
                        ['IBAN IE91 NQHB 9311 5204 8711 93', 'IBAN'],
                      ].map(([line, tag], i) => (
                        <li key={tag} className="flex items-center justify-between gap-3">
                          <mark className="hl-line" style={{ '--d': i } as CSSProperties}>
                            {line}
                          </mark>
                          <span className="hidden shrink-0 rounded-full bg-[#f1f4f8] px-2 py-0.5 font-sans text-[0.75rem] font-medium text-ink-2 sm:inline">{tag}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-5 text-[0.9375rem] text-[#586273]">If you have already paid, please disregard this notice.</p>
                  </div>
                </div>
              </div>
            </figure>
          </BorderBeam>
        </Rise>

        {/* Highlighter tape: the checks the owl runs */}
        <div className="relative mt-[-3.5rem] h-40 sm:h-44" role="region" aria-label="Checks PlainPaper runs">
          <InfiniteRibbon rotation={-3} duration={46} className="absolute top-14">
            <RibbonItems />
          </InfiniteRibbon>
          <div aria-hidden="true">
            <InfiniteRibbon rotation={2.5} duration={52} reverse tone="ink" className="absolute top-16 opacity-95">
              <RibbonItems />
            </InfiniteRibbon>
          </div>
        </div>
      </section>

      {/* ---------- How it works: three stages ---------- */}
      <Frame tone="marble">
        <section aria-labelledby="lp-how" className="px-6 py-20 sm:px-12 md:py-28">
          <Rise className="mx-auto max-w-[44rem] text-center">
            <Eyebrow>How it works</Eyebrow>
            <h2 id="lp-how" className="mt-4 font-display text-[clamp(2.4rem,1.4rem+3.4vw,4rem)] leading-[1] font-normal tracking-[-0.02em]">
              From notice to reply. <em className="italic text-ink-2">No guessing.</em>
            </h2>
          </Rise>
          <ol className="mt-14 grid gap-6 md:grid-cols-3">
            {[
              {
                n: '01',
                title: 'Vet the notice',
                meta: 'One page',
                body: 'Deadline, amount and reference are marked on the page. The IBAN checksum and the phone number are checked. Printed orders to the AI are flagged, not followed.',
                img: '/landing/notice.webp',
                h: 955,
                alt: 'PlainPaper’s notice screen: Act now, a final payment notice from North Quay Housing, deadline 18 January 2027, amount EUR 1,240.00, next to the original letter with each fact highlighted.',
              },
              {
                n: '02',
                title: 'Check the receipts',
                meta: 'Up to five, read at once',
                body: 'Each receipt is lined up with the notice field by field. The digit that differs is marked, and a number in the wrong field is caught.',
                img: '/landing/receipts.webp',
                h: 708,
                // The capture starts mid-heading: drop its top 24px so the crop opens on the receipt cards.
                crop: 'aspect-[1600/684] object-cover object-bottom',
                alt: 'Four sample receipts checked against the notice: B matches, C has the right digits in the wrong field, E has a different reference, D needs a retake.',
              },
              {
                n: '03',
                title: 'Review the reply',
                meta: 'Nothing is sent',
                body: 'Every sentence cites a printed line. You review it and copy it yourself. Change a receipt and the draft is withdrawn at once.',
                img: '/landing/reply.webp',
                h: 1163,
                alt: 'The reply draft: every factual sentence cites a line on the bill or the receipt, with a review checkbox before copying.',
              },
            ].map((s, i) => (
              <li key={s.n} className="list-none">
                <Rise delay={i * 0.08} className="group h-full">
                  <article className="flex h-full flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_0_0_1px_rgba(13,22,38,0.07),0_20px_40px_-28px_rgba(31,63,112,0.4)] transition-transform duration-300 ease-out hover:-translate-y-1">
                    <div className="relative aspect-[16/10] overflow-hidden bg-gradient-to-b from-sky-100 to-sky-50">
                      <img
                        src={s.img}
                        alt={s.alt}
                        width={1600}
                        height={s.h}
                        loading="lazy"
                        className={cn(
                          'absolute top-5 left-5 h-auto w-[180%] max-w-none origin-top-left rounded-tl-[10px] bg-white shadow-[0_0_0_1px_rgba(13,22,38,0.08),0_12px_30px_-12px_rgba(31,63,112,0.4)] transition-transform duration-500 ease-out group-hover:scale-[1.03]',
                          s.crop,
                        )}
                      />
                    </div>
                    <div className="flex flex-1 flex-col gap-2 p-6">
                      <p className="flex items-baseline justify-between gap-3">
                        <span className="font-mono text-[0.8125rem] text-ink-3">{s.n}</span>
                        <span className="text-[0.8125rem] text-ink-3">{s.meta}</span>
                      </p>
                      <h3 className="text-[1.25rem] font-semibold tracking-[-0.01em]">{s.title}</h3>
                      <p className="text-[1rem] leading-[1.55] text-ink-2">{s.body}</p>
                    </div>
                  </article>
                </Rise>
              </li>
            ))}
          </ol>
        </section>
      </Frame>

      {/* ---------- Benchmark ---------- */}
      <Frame>
        <section aria-labelledby="lp-bench" className="grid gap-14 px-6 py-20 sm:px-12 md:grid-cols-[0.9fr_1.1fr] md:py-28">
          <div>
            <Rise>
              <Eyebrow>Benchmark · 38 synthetic letters</Eyebrow>
              <h2 id="lp-bench" className="mt-4 font-display text-[clamp(2.4rem,1.4rem+3.4vw,4rem)] leading-[1] font-normal tracking-[-0.02em] text-balance">
                Every expected trap caught.
              </h2>
            </Rise>
            <Rise delay={0.1} className="mt-8 flex flex-wrap items-end gap-4">
              <MechanicalOdometer value={17} digits={2} label="PlainPaper · of 17" />
              <MechanicalOdometer value={13} digits={2} label="Plain call · of 15" className="odo--dim" />
            </Rise>
            <Rise delay={0.2}>
              <p className="mt-8 max-w-[30rem] text-[1rem] leading-[1.6] text-ink-3">
                A plain model call on the same text caught 13 of 15. Run live on 16 Dec 2026 through Fireworks Auto on both sides. Where
                the plain call wins, it shows. Every letter is in the repository.
              </p>
            </Rise>
          </div>

          <Rise delay={0.1}>
            <div role="table" aria-label="Benchmark, percentage of letters handled correctly" className="grid gap-6">
              <div role="rowgroup" className="sr-only">
                <div role="row">
                  <span role="columnheader">Check</span>
                  <span role="columnheader">Plain model call</span>
                  <span role="columnheader">PlainPaper</span>
                </div>
              </div>
              <div role="rowgroup" className="grid gap-6">
                {BENCH.map((row, i) => (
                  <div role="row" key={row.label} className="grid gap-2">
                    <span role="rowheader" className="text-[1rem] font-medium">
                      {row.label}
                    </span>
                    <Bar role="cell" value={pct(row.ours)} raw={row.ours} who="PlainPaper" tone="ink" delay={i * 0.06} />
                    <Bar role="cell" value={pct(row.naive)} raw={row.naive} who="Plain call" tone="silver" delay={i * 0.06 + 0.05} />
                  </div>
                ))}
              </div>
            </div>
          </Rise>
        </section>

        <section aria-labelledby="lp-bench-receipts" className="grid gap-10 border-t border-ink/10 px-6 py-16 sm:px-12 md:grid-cols-[0.9fr_1.1fr] md:py-20">
          <Rise>
            <Eyebrow>Receipts · 24 held-out pairs</Eyebrow>
            <h3 id="lp-bench-receipts" className="mt-4 font-display text-[clamp(2rem,1.3rem+2.4vw,3rem)] leading-[1.02] font-normal tracking-[-0.02em] text-balance">
              No wrong receipt approved.
            </h3>
            <p className="mt-6 max-w-[30rem] text-[1rem] leading-[1.6] text-ink-3">
              Bill and receipt pairs, 10 of them phone photos and 14 rendered, run live through Fireworks on 17 Dec 2026 after fixing
              what{' '}
              <a className="underline decoration-ink/30 underline-offset-4 hover:decoration-ink" href={`${REPO_URL}/blob/main/evaluation/cases/blind-run-1.md`}>
                the blind first run
              </a>{' '}
              found. That run is kept as it was.
            </p>
          </Rise>

          <Rise delay={0.1}>
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">Receipt benchmark on 24 held-out pairs: PlainPaper against a rules-only check and a single prompt</caption>
              <thead>
                <tr className="font-mono text-[0.6875rem] tracking-[0.04em] text-ink-3 uppercase sm:text-[0.75rem] sm:tracking-[0.12em]">
                  <th scope="col" className="pb-3 font-medium">
                    <span className="sr-only">Check</span>
                  </th>
                  <th scope="col" className="pb-3 text-right font-medium text-ink">PlainPaper</th>
                  <th scope="col" className="pb-3 text-right font-medium">Rules only</th>
                  <th scope="col" className="pb-3 text-right font-medium">One prompt</th>
                </tr>
              </thead>
              <tbody>
                {CASE_BENCH.map((row) => (
                  <tr key={row.label} className="border-t border-ink/10">
                    <th scope="row" className="py-4 pr-4 font-medium">
                      {row.label}
                      <span className="block text-[0.8125rem] font-normal text-ink-3">{row.hint}</span>
                    </th>
                    <td className="py-4 text-right font-mono text-[1.0625rem] font-semibold tabular-nums">{row.ours}</td>
                    <td className="py-4 pl-4 text-right font-mono tabular-nums text-ink-3">{row.rules}</td>
                    <td className="py-4 pl-4 text-right font-mono tabular-nums text-ink-3">{row.prompt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-6 text-[0.9375rem] leading-[1.6] text-ink-3">
              <span className="font-medium text-ink">1.66 s</span> median per case, <span className="font-medium text-ink">$0.0021</span> per case, 0/24 runtime errors.
              Reading bill and receipt in parallel on Fireworks Ultra-Fast took 1.73 s against 3.08 s one after the other (median, 6 alternating
              pairs, concurrency 2).
            </p>
          </Rise>
        </section>
      </Frame>

      {/* ---------- Try a receipt ---------- */}
      <Frame tone="marble">
        <section aria-labelledby="lp-try" className="grid items-start gap-12 px-6 py-20 sm:px-12 md:grid-cols-[1fr_1fr] md:py-28">
          <div>
            <Rise>
              <Eyebrow>Try it here</Eyebrow>
              <h2 id="lp-try" className="mt-4 font-display text-[clamp(2.4rem,1.4rem+3.4vw,4rem)] leading-[1] font-normal tracking-[-0.02em]">
                Which receipt pays it?
              </h2>
              <p className="mt-5 max-w-[30rem] text-[1.0625rem] leading-[1.6] text-ink-2">
                The notice asks for reference <span className="hl-chip font-mono">{NOTICE_REF}</span>. Pick a receipt and the owl lines it up,
                digit by digit.
              </p>
            </Rise>
            <Rise delay={0.1}>
              <div className="mt-8 grid grid-cols-2 gap-3" role="group" aria-label="Sample receipts">
                {RECEIPTS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={r.id === picked}
                    onClick={() => setPicked(r.id)}
                    className="pick group flex flex-col gap-1 rounded-2xl bg-white p-4 text-left shadow-[0_0_0_1px_rgba(13,22,38,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_rgba(13,22,38,0.14),0_12px_24px_-16px_rgba(31,63,112,0.5)]"
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-[0.9375rem] font-semibold">Receipt {r.id}</span>
                      <StatusDot status={r.status} />
                    </span>
                    <span className="font-mono text-[1.0625rem]">
                      {r.reference ? <Digits value={r.reference} against={NOTICE_REF} /> : <span className="text-ink-3">······</span>}
                    </span>
                    <span className="text-[0.875rem] text-ink-3">{r.note}</span>
                  </button>
                ))}
              </div>
              <p className="mt-5 text-[0.9375rem] text-ink-3">
                The four sample receipts from the app, all for €1,240.00. In the app they are read at the same time.{' '}
                <a href={RECEIPTS_URL} className="font-medium text-ink underline decoration-hl decoration-2 underline-offset-4">
                  Check them in the app
                </a>
              </p>
            </Rise>
          </div>

          <Rise delay={0.15}>
            <ReceiptPrinter printKey={receipt.id}>
              <div className="relative bg-white px-6 pt-6 pb-5 font-mono text-[0.875rem] text-[#1c2433] shadow-[0_18px_40px_-20px_rgba(31,63,112,0.45)]">
                <p className="text-center tracking-[0.18em]">HARBORVIEW BANK</p>
                <p className="text-center text-[0.75rem] text-[#586273]">Payment confirmation · Receipt {receipt.id}</p>
                <hr className="my-4 border-0 border-t border-dashed border-ink/25" />
                <dl className="grid gap-1.5">
                  <Row k="Date" v={receipt.dated} />
                  <Row k="Payee" v="North Quay Housing" />
                  <Row k="Amount" v="EUR 1,240.00" />
                  <Row k="Transaction ID" v={receipt.txn} />
                </dl>
                <div className="mt-4 rounded-lg bg-[#f7f9fc] p-3 shadow-[inset_0_0_0_1px_rgba(13,22,38,0.06)]" aria-live="polite">
                  <p className="text-[0.75rem] text-[#586273]">Payment reference vs notice</p>
                  <p className="mt-1 flex items-center justify-between text-[1.375rem]">
                    {receipt.reference ? (
                      <Digits value={receipt.reference} against={NOTICE_REF} decode={receipt.id} />
                    ) : (
                      <span className="text-[1rem] text-[#8a94a3]">cut off</span>
                    )}
                    <span className="text-[0.875rem] text-[#586273]">{NOTICE_REF}</span>
                  </p>
                </div>
                <p className="mt-4 font-sans text-[0.9375rem] leading-snug text-ink-2">
                  <strong className="text-ink">{receipt.statusLabel}.</strong> {receipt.verdict}
                </p>
                <Barcode value={receipt.txn + receipt.id} className="mt-5 h-10 w-full text-ink" />
                <span className={cn('stamp', `stamp--${receipt.status}`)} aria-hidden="true">
                  {receipt.status === 'match' ? 'Pays it' : receipt.status === 'retake' ? 'Retake' : 'Not this one'}
                </span>
                <span className="receipt-tear" aria-hidden="true" />
              </div>
            </ReceiptPrinter>
          </Rise>
        </section>
      </Frame>

      {/* ---------- Never ---------- */}
      <Frame>
        <section aria-labelledby="lp-never" className="px-6 py-20 sm:px-12 md:py-24">
          <Rise className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <Eyebrow className="text-crimson">Refusals</Eyebrow>
              <h2 id="lp-never" className="mt-4 font-display text-[clamp(2.2rem,1.4rem+2.8vw,3.5rem)] leading-[1] font-normal tracking-[-0.02em]">
                What PlainPaper will never do
              </h2>
            </div>
          </Rise>
          <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {NEVER.map(([what, why], i) => (
              <li key={what} className="list-none">
                <Rise delay={i * 0.05} className="h-full">
                  <div className="h-full rounded-2xl bg-white p-5 shadow-[0_0_0_1px_rgba(13,22,38,0.08)]">
                    <span className="grid size-8 place-items-center rounded-full bg-crimson-soft text-crimson" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </span>
                    <p className="mt-4 text-[1.0625rem] font-semibold">
                      <span className="sr-only">Never: </span>
                      {what}
                    </p>
                    <p className="mt-1 text-[0.9375rem] leading-snug text-ink-3">{why}</p>
                  </div>
                </Rise>
              </li>
            ))}
          </ul>
        </section>
      </Frame>

      {/* ---------- Close: back to the sky ---------- */}
      <section aria-labelledby="lp-close" className="relative isolate overflow-hidden">
        <DaylightSky className="absolute! inset-0 -z-10" />
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-40 bg-gradient-to-b from-white to-transparent" />
        <div className="mx-auto flex max-w-[78rem] flex-col items-center px-6 pt-28 pb-16 text-center">
          <OwlMascot size={132} mood="happy" className="perch" />
          <h2 id="lp-close" className="mt-6 font-display text-[clamp(2.6rem,1.4rem+4.2vw,5rem)] leading-[0.98] font-normal tracking-[-0.025em]">
            Hand the owl <em className="italic">your paperwork.</em>
          </h2>
          <p className="mt-5 max-w-[34rem] text-[1.0625rem] leading-[1.6] text-ink-2">
            The samples run in your browser: no account, no upload and no model call. Live reading of your own photos needs the local setup
            in the repository.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href={NOTICE_URL} className="btn-ink h-12 px-6 text-[1rem]">
              Vet the sample notice <span aria-hidden="true">→</span>
            </a>
            <a href={RECEIPTS_URL} className="btn-white h-12 px-6 text-[1rem]">
              Check the sample receipts
            </a>
          </div>

          <footer className="mt-24 grid w-full gap-8 rounded-[22px] bg-white/80 p-8 text-left shadow-[0_0_0_1px_rgba(13,22,38,0.07)] backdrop-blur-xl sm:grid-cols-2 lg:grid-cols-4">
            <FootCol title="The app">
              <a href={NOTICE_URL}>Vet the sample notice</a>
              <a href={RECEIPTS_URL}>Check the sample receipts</a>
              <a href="/app" onClick={open}>
                Paste your own letter
              </a>
            </FootCol>
            <FootCol title="The project">
              <a href={REPO_URL}>Source on GitHub</a>
              <a href={`${REPO_URL}/blob/main/evaluation/benchmark/latest.md`}>Every benchmark letter</a>
              <a href={`${REPO_URL}/blob/main/evaluation/cases/latest.md`}>The receipt benchmark</a>
              <a href={`${REPO_URL}/blob/main/LICENSE`}>MIT licence</a>
            </FootCol>
            <FootCol title="Built with">
              <a href="https://fireworks.ai">Live inference via Fireworks AI</a>
              <span>Built with Fireworks Nexus</span>
              <span>Apple Vision for on-device OCR</span>
              <span>React, Vite, Tailwind and Motion</span>
            </FootCol>
            <FootCol title="Credits">
              <span>Type: Instrument Serif, Geist, Geist Mono (OFL)</span>
            </FootCol>
            <p className="text-[0.875rem] text-ink-3 sm:col-span-2 lg:col-span-4">Fictional demo letters only. Not legal or financial advice.</p>
          </footer>
        </div>
      </section>
    </main>
  );
}

/* ---------- Pieces ---------- */

function RibbonItems() {
  return (
    <>
      {CHECKS.map((c) => (
        <span key={c} className="mx-6 inline-flex items-center gap-2 font-mono text-[0.875rem] font-medium tracking-[0.12em] whitespace-nowrap uppercase">
          <span aria-hidden="true">✓</span> {c}
        </span>
      ))}
    </>
  );
}

function Tick() {
  return (
    <span className="grid size-5 place-items-center rounded-full bg-[#eff8f2] text-[#0b6b40]" aria-hidden="true">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5 10 17 19 7" />
      </svg>
    </span>
  );
}

function StatusDot({ status }: { status: Receipt['status'] }) {
  const map = {
    match: ['bg-[#12a150]', 'Match'],
    conflict: ['bg-crimson', 'Conflict'],
    retake: ['bg-[#e0a800]', 'Retake'],
  } as const;
  const [bg, word] = map[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium text-ink-3">
      <span className={cn('size-2 rounded-full', bg)} aria-hidden="true" />
      {word}
    </span>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-[#586273]">{k}</dt>
      <dd className="m-0 text-right">{v}</dd>
    </div>
  );
}

function Bar({
  value,
  raw,
  who,
  tone,
  delay,
  role,
}: {
  value: number;
  raw: readonly [number, number];
  who: string;
  tone: 'ink' | 'silver';
  delay: number;
  role: string;
}) {
  const reduced = useReducedMotion();
  return (
    <span role={role} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3">
      <span className={cn('text-[0.8125rem] font-semibold', tone === 'ink' ? 'text-ink' : 'text-ink-3')}>{who}</span>
      <span className="relative h-6 overflow-hidden rounded-full bg-[#f1f4f8]" aria-hidden="true">
        <motion.span
          className={cn('absolute inset-y-0 left-0 rounded-full', tone === 'ink' ? 'bar-ink' : 'bar-silver')}
          initial={reduced ? false : { width: '0%' }}
          whileInView={{ width: `${Math.max(value, 2)}%` }}
          viewport={{ once: true, margin: '0px 0px -10% 0px' }}
          transition={{ duration: reduced ? 0 : 1.1, ease, delay: reduced ? 0 : delay }}
        />
      </span>
      <span className={cn('w-[8.5rem] text-right font-mono text-[0.9375rem] whitespace-nowrap', tone === 'ink' ? 'font-semibold text-ink' : 'text-ink-3')}>
        {value}% <span className="text-ink-3">({raw[0]}/{raw[1]})</span>
      </span>
    </span>
  );
}

function FootCol({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="foot-col flex flex-col gap-2 text-[0.9375rem] text-ink-2">
      <h2 className="mb-1 text-[0.8125rem] font-semibold tracking-[0.08em] text-ink uppercase">{title}</h2>
      {children}
    </div>
  );
}
