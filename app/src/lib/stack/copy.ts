/**
 * UI copy for the Owly stack reader.
 *
 * Deterministic fixed copy — never model-written.
 */
import type { StackError, StackPageKind } from './types.ts';

/** Copy for "Ask your papers" on the stack overview. */
export interface AskCopy {
  title: string;
  intro: string;
  inputLabel: string;
  placeholder: string;
  submit: string;
  asking: string;
  suggestionsLabel: string;
  /** Questions the 24-page sample bundle can answer. */
  sampleSuggestions: string[];
  showPage: (page: number) => string;
  pageChip: (page: number) => string;
  answeredIn: (seconds: string) => string;
  checkedNote: string;
  notFound: string;
  leftOut: (n: number) => string;
  dropped: (n: number) => string;
  liveDisabled: string;
  rateLimited: string;
  failed: string;
  sourceTitle: (page: number) => string;
  loadingPage: string;
}

export interface StackCopy {
  ask: AskCopy;
  backHome: string;
  summaryAndPages: string;
  backToStack: (pageRange: string, multi: boolean) => string;
  cancel: string;
  readingTitle: string;
  classifyingTitle: string;
  extractingTitle: string;
  cancelledTitle: string;
  errorTitle: string;
  doneTitle: (documents: number, needYou: number) => string;
  summaryLine: (pages: number, seconds: string, documents: number, needYou: number, payments: number) => string;
  progressLine: (read: number, total: number, classified: number) => string;
  ocrBreakdown: (textPages: number, ocrPages: number) => string;
  pageLabel: (range: string, multi: boolean) => string;
  kinds: Record<StackPageKind, string>;
  openCard: string;
  openDocument: string;
  backToAll: string;
  receiptUnavailable: string;
  checkReceipt: string;
  checkingCard: string;
  cardFailed: string;
  skippedCapNote: (limit: number) => string;
  hostileWarning: string;
  blockedTitle: string;
  blockedBody: string;
  unverifiedNote: string;
  trapsCount: (n: number) => string;
  deadlineLabel: string;
  amountLabel: string;
  requestedLabel: string;
  fromLabel: string;
  actionableHeading: string;
  informationalHeading: string;
  ignoredToggle: (count: number) => string;
  noUrgentBody: string;
  noDocumentsBody: string;
  tryAgain: string;
  photoLabel: (n: number) => string;
  partLabel: (range: string, multi: boolean) => string;
  factPage: (page: number) => string;
  summarizing: string;
  summaryFailed: string;
  notSummarizedNote: (limit: number) => string;
  keyPointsTitle: string;
  pagesToggle: (n: number) => string;
  noPageSummary: string;
  scamLabel: string;
  cautionLabel: string;
  riskReasonsTitle: string;
  scamBannerTitle: (n: number) => string;
  scamBannerBody: string;
  intakeDropCta: string;
  intakeDropHint: string;
  intakePdfBtn: string;
  intakeMixError: string;
  intakeCapImagesError: (actual: number, limit: number) => string;
  intakeCapPdfHint: string;
  /** Localized error text; null keeps the pipeline's own (English) wording. */
  errorText: (error: StackError) => { message: string; recovery: string[] } | null;
}

export const STACK_COPY: StackCopy = {
  ask: {
    title: 'Ask your papers',
    intro: 'Ask a question. Every answer shows the page and the line it comes from.',
    inputLabel: 'Your question',
    placeholder: 'e.g. When does my insurance renew?',
    submit: 'Ask',
    asking: 'Reading your pages…',
    suggestionsLabel: 'Try',
    sampleSuggestions: [
      'When does my home insurance renew, and what will it cost?',
      'How much is my rent, and when is it due?',
      'What do I need to pay before the end of January?',
    ],
    showPage: (page) => `Show where this comes from: page ${page}`,
    pageChip: (page) => `Page ${page}`,
    answeredIn: (seconds) => `Answered in ${seconds}`,
    checkedNote: 'Every sentence was checked against the printed page.',
    notFound: 'I couldn’t find that in your papers. Nothing was guessed.',
    leftOut: (n) => `${n} ${n === 1 ? 'page' : 'pages'} from a likely scam or with instructions to the AI ${n === 1 ? 'was' : 'were'} left out.`,
    dropped: (n) => `${n} ${n === 1 ? 'sentence was' : 'sentences were'} dropped: not printed on the page.`,
    liveDisabled: 'Asking needs live reading, which is off right now.',
    rateLimited: 'Too many questions for now. Wait a minute, then ask again. If it keeps happening, today’s limit is used up and starts again at midnight UTC.',
    failed: 'Owly couldn’t answer just now. Try again.',
    sourceTitle: (page) => `Where this comes from · Page ${page}`,
    loadingPage: 'Loading the page…',
  },
  backHome: 'New check',
  summaryAndPages: 'Summary and pages',
  backToStack: (range, multi) => (multi ? `Back to documents · Pages ${range}` : `Back to documents · Page ${range}`),
  cancel: 'Stop reading',
  readingTitle: 'Reading every page…',
  classifyingTitle: 'Sorting pages into documents…',
  extractingTitle: 'Summarising and checking each document…',
  cancelledTitle: 'Reading stopped',
  errorTitle: 'Could not read these pages',
  doneTitle: (documents, needYou) =>
    documents === 0
      ? 'Nothing to summarise'
      : needYou === 0
        ? `${documents} ${documents === 1 ? 'document' : 'documents'}, nothing urgent`
        : documents === 1
          ? '1 document needs you'
          : `${needYou} of ${documents} documents ${needYou === 1 ? 'needs' : 'need'} you`,
  summaryLine: (pages, seconds, documents, needYou, payments) =>
    `${pages} ${pages === 1 ? 'page' : 'pages'} read in ${seconds} · ${documents} ${documents === 1 ? 'document' : 'documents'} · ${needYou} ${needYou === 1 ? 'needs' : 'need'} you · ${payments} ${payments === 1 ? 'payment' : 'payments'}`,
  progressLine: (read, total, classified) =>
    total > 0
      ? `${read} of ${total} pages read · ${classified} sorted`
      : `${read} pages read…`,
  ocrBreakdown: (textPages, ocrPages) =>
    ocrPages > 0 && textPages > 0
      ? `${textPages} text · ${ocrPages} scanned (OCR)`
      : ocrPages > 0
        ? `${ocrPages} scanned (OCR)`
        : `${textPages} text`,
  pageLabel: (range, multi) => (multi ? `Pages ${range}` : `Page ${range}`),
  kinds: {
    payment_demand: 'Payment request',
    deadline_or_action: 'Needs action',
    informational: 'For your records',
    irrelevant: 'Filler',
  },
  openCard: 'Open checked card',
  openDocument: 'Open',
  backToAll: 'All documents',
  receiptUnavailable: 'No receipt check: Owly could not confirm one requested amount on the page.',
  checkReceipt: 'Check your receipt',
  checkingCard: 'Checking facts and traps…',
  cardFailed: 'Could not check this document automatically. Check the original page.',
  skippedCapNote: (limit) => `Not checked yet. Owly checks the ${limit} most urgent documents first.`,
  hostileWarning: 'Suspicious instructions detected — inspect carefully',
  blockedTitle: 'Don’t pay or call from this document',
  blockedBody: 'Owly found a safety warning or hidden instructions on this page. Open the card to inspect the flagged lines.',
  unverifiedNote: 'Check this card with a person before acting on it.',
  trapsCount: (n) => `${n} ${n === 1 ? 'warning' : 'warnings'} to check`,
  deadlineLabel: 'Deadline',
  amountLabel: 'Amount',
  requestedLabel: 'Amount requested',
  fromLabel: 'From',
  actionableHeading: 'Needs you',
  informationalHeading: 'For your records',
  ignoredToggle: (count) => `${count} ${count === 1 ? 'page' : 'pages'} of filler: covers, blanks, ads`,
  noUrgentBody: 'Nothing here asks you to pay or act. Every document is summarised below.',
  noDocumentsBody: 'Every page was filler: covers, blank pages or ads.',
  tryAgain: 'Start a new check',
  photoLabel: (n) => `Photo ${n}`,
  partLabel: (range, multi) => (multi ? `Parts ${range}` : `Part ${range}`),
  factPage: (page) => `p. ${page}`,
  summarizing: 'Summarising…',
  summaryFailed: 'Summary and scam check unavailable. Review the original pages or try again.',
  notSummarizedNote: (limit) => `Not summarised. Owly summarises the first ${limit} documents.`,
  keyPointsTitle: 'Key points',
  pagesToggle: (n) => `Page by page (${n})`,
  noPageSummary: 'No summary for this page.',
  scamLabel: 'Looks like a scam',
  cautionLabel: 'Check carefully',
  riskReasonsTitle: 'Why Owly is wary',
  scamBannerTitle: (n) => (n === 1 ? '1 document looks like a scam' : `${n} documents look like scams`),
  scamBannerBody: 'Don’t pay, call or reply from it until you have checked with the sender through a number you already trust.',
  errorText: () => null,
  intakeDropCta: 'Choose a photo, several photos, or a PDF',
  intakeDropHint: 'or drop them anywhere · up to 60 PDF pages or 12 JPEG/PNG photos',
  intakePdfBtn: 'Upload PDF',
  intakeMixError: 'Drop either one PDF (up to 60 pages) or up to 12 JPEG/PNG photos at once.',
  intakeCapImagesError: (actual, limit) => `You selected ${actual} photos. Stack reader accepts up to ${limit} photos at once.`,
  intakeCapPdfHint: 'PDFs up to 60 pages are read right in your browser.',
};
