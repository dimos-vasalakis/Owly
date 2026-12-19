/**
 * Localized UI copy for Owly Stack reader (English, Spanish, Greek).
 *
 * Deterministic fixed copy — never model-written.
 */
import type { CardLanguage } from '../card-translation.ts';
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
  languageLabel: string;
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

const EN: StackCopy = {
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
    rateLimited: 'Too many questions at once. Wait a minute, then ask again.',
    failed: 'Owly couldn’t answer just now. Try again.',
    sourceTitle: (page) => `Where this comes from · Page ${page}`,
    loadingPage: 'Loading the page…',
  },
  backHome: 'New check',
  summaryAndPages: 'Summary and pages',
  backToStack: (range, multi) => (multi ? `Back to documents · Pages ${range}` : `Back to documents · Page ${range}`),
  cancel: 'Stop reading',
  languageLabel: 'Overview language',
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

const ES: StackCopy = {
  ask: {
    title: 'Pregunta a tus papeles',
    intro: 'Haz una pregunta. Cada respuesta muestra la página y la línea de donde sale.',
    inputLabel: 'Tu pregunta',
    placeholder: 'p. ej. ¿Cuándo se renueva mi seguro?',
    submit: 'Preguntar',
    asking: 'Leyendo tus páginas…',
    suggestionsLabel: 'Prueba',
    sampleSuggestions: [
      '¿Cuándo se renueva mi seguro de hogar y cuánto costará?',
      '¿Cuánto es el alquiler y cuándo se paga?',
      '¿Qué tengo que pagar antes de finales de enero?',
    ],
    showPage: (page) => `Mostrar de dónde sale: página ${page}`,
    pageChip: (page) => `Página ${page}`,
    answeredIn: (seconds) => `Respondido en ${seconds}`,
    checkedNote: 'Cada frase se comprobó con la página impresa.',
    notFound: 'No encontré eso en tus papeles. No se ha adivinado nada.',
    leftOut: (n) => `Se ${n === 1 ? 'dejó fuera 1 página' : `dejaron fuera ${n} páginas`} de una posible estafa o con instrucciones para la IA.`,
    dropped: (n) => (n === 1 ? 'Se descartó 1 frase: no estaba impresa en la página.' : `Se descartaron ${n} frases: no estaban impresas en la página.`),
    liveDisabled: 'Para preguntar hace falta la lectura en vivo, que ahora está desactivada.',
    rateLimited: 'Demasiadas preguntas a la vez. Espera un minuto y vuelve a preguntar.',
    failed: 'Owly no ha podido responder ahora. Inténtalo de nuevo.',
    sourceTitle: (page) => `De dónde sale · Página ${page}`,
    loadingPage: 'Cargando la página…',
  },
  backHome: 'Nueva revisión',
  summaryAndPages: 'Resumen y páginas',
  backToStack: (range, multi) => (multi ? `Volver a los documentos · Págs. ${range}` : `Volver a los documentos · Pág. ${range}`),
  cancel: 'Detener lectura',
  languageLabel: 'Idioma del resumen',
  readingTitle: 'Leyendo cada página…',
  classifyingTitle: 'Ordenando las páginas en documentos…',
  extractingTitle: 'Resumiendo y comprobando cada documento…',
  cancelledTitle: 'Lectura detenida',
  errorTitle: 'No se pudieron leer estas páginas',
  doneTitle: (documents, needYou) =>
    documents === 0
      ? 'Nada que resumir'
      : needYou === 0
        ? `${documents} ${documents === 1 ? 'documento' : 'documentos'}, nada urgente`
        : documents === 1
          ? '1 documento requiere su atención'
          : `${needYou} de ${documents} documentos ${needYou === 1 ? 'requiere' : 'requieren'} su atención`,
  summaryLine: (pages, seconds, documents, needYou, payments) =>
    `${pages} ${pages === 1 ? 'página leída' : 'páginas leídas'} en ${seconds} · ${documents} ${documents === 1 ? 'documento' : 'documentos'} · ${needYou} ${needYou === 1 ? 'requiere' : 'requieren'} acción · ${payments} ${payments === 1 ? 'pago' : 'pagos'}`,
  progressLine: (read, total, classified) =>
    total > 0
      ? `${read} de ${total} páginas leídas · ${classified} clasificadas`
      : `${read} páginas leídas…`,
  ocrBreakdown: (textPages, ocrPages) =>
    ocrPages > 0 && textPages > 0
      ? `${textPages} con texto · ${ocrPages} escaneadas (OCR)`
      : ocrPages > 0
        ? `${ocrPages} escaneadas (OCR)`
        : `${textPages} con texto`,
  pageLabel: (range, multi) => (multi ? `Páginas ${range}` : `Página ${range}`),
  kinds: {
    payment_demand: 'Solicitud de pago',
    deadline_or_action: 'Requiere acción',
    informational: 'Para su archivo',
    irrelevant: 'Relleno',
  },
  openCard: 'Abrir tarjeta verificada',
  openDocument: 'Abrir',
  backToAll: 'Todos los documentos',
  receiptUnavailable: 'Sin revisión de recibo: Owly no pudo confirmar un único importe solicitado en la página.',
  checkReceipt: 'Revisar su recibo',
  checkingCard: 'Comprobando datos y trampas…',
  cardFailed: 'No se pudo comprobar este documento automáticamente. Revise la página original.',
  skippedCapNote: (limit) => `Sin comprobar aún. Owly revisa primero los ${limit} documentos más urgentes.`,
  hostileWarning: 'Instrucciones sospechosas detectadas — revise con cuidado',
  blockedTitle: 'No pague ni llame a partir de este documento',
  blockedBody: 'Owly encontró una advertencia o instrucciones ocultas en esta página. Abra la tarjeta para revisar las líneas marcadas.',
  unverifiedNote: 'Revise esta tarjeta con una persona antes de actuar.',
  trapsCount: (n) => `${n} ${n === 1 ? 'aviso' : 'avisos'} por revisar`,
  deadlineLabel: 'Fecha límite',
  amountLabel: 'Importe',
  requestedLabel: 'Importe solicitado',
  fromLabel: 'De',
  actionableHeading: 'Requiere su atención',
  informationalHeading: 'Para su archivo',
  ignoredToggle: (count) => `${count} ${count === 1 ? 'página' : 'páginas'} de relleno: portadas, en blanco, publicidad`,
  noUrgentBody: 'Nada aquí le pide pagar ni actuar. Cada documento está resumido abajo.',
  noDocumentsBody: 'Todas las páginas eran relleno: portadas, páginas en blanco o publicidad.',
  tryAgain: 'Empezar una nueva revisión',
  photoLabel: (n) => `Foto ${n}`,
  partLabel: (range, multi) => (multi ? `Partes ${range}` : `Parte ${range}`),
  factPage: (page) => `pág. ${page}`,
  summarizing: 'Resumiendo…',
  summaryFailed: 'Resumen y detección de estafas no disponibles. Revise las páginas originales o inténtelo de nuevo.',
  notSummarizedNote: (limit) => `Sin resumir. Owly resume los primeros ${limit} documentos.`,
  keyPointsTitle: 'Puntos clave',
  pagesToggle: (n) => `Página por página (${n})`,
  noPageSummary: 'Sin resumen para esta página.',
  scamLabel: 'Parece una estafa',
  cautionLabel: 'Revise con cuidado',
  riskReasonsTitle: 'Por qué Owly desconfía',
  scamBannerTitle: (n) => (n === 1 ? '1 documento parece una estafa' : `${n} documentos parecen estafas`),
  scamBannerBody: 'No pague, llame ni responda a partir de él hasta comprobarlo con el remitente por un número en el que ya confíe.',
  errorText: (e) => {
    switch (e.code) {
      case 'too_many_pdf_pages':
        return { message: `Este PDF tiene ${e.actual} páginas. El lector de pilas admite hasta ${e.limit}.`, recovery: [`Divide el PDF en partes de ${e.limit} páginas o menos y vuelve a intentarlo.`] };
      case 'text_too_long':
        return { message: `Este texto equivale a unas ${e.actual} páginas. Owly lee hasta ${e.limit} páginas de texto pegado.`, recovery: ['Pega el texto en partes más cortas y vuelve a intentarlo.'] };
      case 'too_many_images':
        return { message: `Elegiste ${e.actual} fotos. El lector de pilas admite hasta ${e.limit} a la vez.`, recovery: [`Elige ${e.limit} fotos o menos y vuelve a intentarlo.`] };
      case 'invalid_file':
        return e.limit
          ? { message: `Este PDF ocupa ${e.actual} MB. El lector de pilas admite PDF de hasta ${e.limit} MB.`, recovery: ['Divide el PDF en partes más pequeñas y vuelve a intentarlo.'] }
          : { message: 'Owly no pudo usar este archivo. No se ha adivinado nada.', recovery: ['Elige un PDF, o de 1 a 12 fotos JPEG o PNG.'] };
      case 'rate_limited':
        return { message: 'Owly está leyendo muchas cartas desde esta conexión, así que no se leyó nada. No se ha adivinado nada.', recovery: ['Espera un minuto y vuelve a intentarlo.', 'O usa una de las cartas de ejemplo.'] };
      case 'live_disabled':
        return { message: 'La lectura en vivo no está activada en esta copia de Owly. No se ha adivinado nada.', recovery: ['O usa una de las cartas de ejemplo.'] };
      case 'classify_failed':
        return { message: 'Owly no pudo clasificar estas páginas ahora mismo. No se ha adivinado nada.', recovery: ['Vuelve a intentarlo en un momento.', 'O sube una sola carta.'] };
      case 'read_failed':
        return { message: 'Tu navegador no pudo leer este archivo. No se ha adivinado nada.', recovery: ['Comprueba que el PDF no esté protegido con contraseña ni dañado.', 'O sube fotos JPEG/PNG nítidas.'] };
      case 'cancelled':
        return { message: 'Se detuvo la lectura de esta pila. No se ha adivinado nada.', recovery: ['Vuelve a soltar el PDF o las fotos cuando quieras.'] };
    }
  },
  intakeDropCta: 'Elija una foto, varias fotos o un PDF',
  intakeDropHint: 'o suéltelos aquí · hasta 60 páginas PDF o 12 fotos JPEG/PNG',
  intakePdfBtn: 'Subir PDF',
  intakeMixError: 'Suelte un solo PDF (hasta 60 páginas) o hasta 12 fotos JPEG/PNG a la vez.',
  intakeCapImagesError: (actual, limit) => `Seleccionó ${actual} fotos. El lector admite hasta ${limit} fotos a la vez.`,
  intakeCapPdfHint: 'Los PDF de hasta 60 páginas se leen en su navegador.',
};

const EL: StackCopy = {
  ask: {
    title: 'Ρωτήστε τα χαρτιά σας',
    intro: 'Κάντε μια ερώτηση. Κάθε απάντηση δείχνει τη σελίδα και τη γραμμή από όπου προέρχεται.',
    inputLabel: 'Η ερώτησή σας',
    placeholder: 'π.χ. Πότε ανανεώνεται η ασφάλειά μου;',
    submit: 'Ρωτήστε',
    asking: 'Διαβάζω τις σελίδες σας…',
    suggestionsLabel: 'Δοκιμάστε',
    sampleSuggestions: [
      'Πότε ανανεώνεται η ασφάλεια του σπιτιού μου και πόσο θα κοστίσει;',
      'Πόσο είναι το ενοίκιο και πότε πληρώνεται;',
      'Τι πρέπει να πληρώσω πριν από το τέλος Ιανουαρίου;',
    ],
    showPage: (page) => `Δείξε από πού προέρχεται: σελίδα ${page}`,
    pageChip: (page) => `Σελίδα ${page}`,
    answeredIn: (seconds) => `Απαντήθηκε σε ${seconds}`,
    checkedNote: 'Κάθε πρόταση ελέγχθηκε με την τυπωμένη σελίδα.',
    notFound: 'Δεν το βρήκα στα χαρτιά σας. Δεν μαντέψαμε τίποτα.',
    leftOut: (n) => `${n === 1 ? 'Παραλείφθηκε 1 σελίδα' : `Παραλείφθηκαν ${n} σελίδες`} από πιθανή απάτη ή με οδηγίες προς την ΤΝ.`,
    dropped: (n) => (n === 1 ? 'Απορρίφθηκε 1 πρόταση: δεν ήταν τυπωμένη στη σελίδα.' : `Απορρίφθηκαν ${n} προτάσεις: δεν ήταν τυπωμένες στη σελίδα.`),
    liveDisabled: 'Για ερωτήσεις χρειάζεται ζωντανή ανάγνωση, που είναι κλειστή αυτή τη στιγμή.',
    rateLimited: 'Πολλές ερωτήσεις μαζί. Περιμένετε ένα λεπτό και ρωτήστε ξανά.',
    failed: 'Το Owly δεν μπόρεσε να απαντήσει τώρα. Δοκιμάστε ξανά.',
    sourceTitle: (page) => `Από πού προέρχεται · Σελίδα ${page}`,
    loadingPage: 'Φόρτωση της σελίδας…',
  },
  backHome: 'Νέος έλεγχος',
  summaryAndPages: 'Σύνοψη και σελίδες',
  backToStack: (range, multi) => (multi ? `Πίσω στα έγγραφα · Σελ. ${range}` : `Πίσω στα έγγραφα · Σελ. ${range}`),
  cancel: 'Διακοπή ανάγνωσης',
  languageLabel: 'Γλώσσα σύνοψης',
  readingTitle: 'Ανάγνωση κάθε σελίδας…',
  classifyingTitle: 'Ταξινόμηση σελίδων σε έγγραφα…',
  extractingTitle: 'Σύνοψη και έλεγχος κάθε εγγράφου…',
  cancelledTitle: 'Η ανάγνωση σταμάτησε',
  errorTitle: 'Δεν ήταν δυνατή η ανάγνωση των σελίδων',
  doneTitle: (documents, needYou) =>
    documents === 0
      ? 'Τίποτα για σύνοψη'
      : needYou === 0
        ? `${documents} ${documents === 1 ? 'έγγραφο' : 'έγγραφα'}, τίποτα επείγον`
        : documents === 1
          ? '1 έγγραφο χρειάζεται την προσοχή σας'
          : `${needYou} από ${documents} έγγραφα ${needYou === 1 ? 'χρειάζεται' : 'χρειάζονται'} την προσοχή σας`,
  summaryLine: (pages, seconds, documents, needYou, payments) =>
    `${pages} ${pages === 1 ? 'σελίδα' : 'σελίδες'} σε ${seconds} · ${documents} ${documents === 1 ? 'έγγραφο' : 'έγγραφα'} · ${needYou} ${needYou === 1 ? 'χρειάζεται' : 'χρειάζονται'} ενέργεια · ${payments} ${payments === 1 ? 'πληρωμή' : 'πληρωμές'}`,
  progressLine: (read, total, classified) =>
    total > 0
      ? `${read} από ${total} σελίδες · ${classified} ταξινομημένες`
      : `${read} σελίδες διαβάστηκαν…`,
  ocrBreakdown: (textPages, ocrPages) =>
    ocrPages > 0 && textPages > 0
      ? `${textPages} κειμένου · ${ocrPages} σαρωμένες (OCR)`
      : ocrPages > 0
        ? `${ocrPages} σαρωμένες (OCR)`
        : `${textPages} κειμένου`,
  pageLabel: (range, multi) => (multi ? `Σελίδες ${range}` : `Σελίδα ${range}`),
  kinds: {
    payment_demand: 'Απαίτηση πληρωμής',
    deadline_or_action: 'Θέλει ενέργεια',
    informational: 'Για το αρχείο σας',
    irrelevant: 'Περιττό',
  },
  openCard: 'Άνοιγμα κάρτας ελέγχου',
  openDocument: 'Άνοιγμα',
  backToAll: 'Όλα τα έγγραφα',
  receiptUnavailable: 'Χωρίς έλεγχο απόδειξης: το Owly δεν μπόρεσε να επιβεβαιώσει ένα μοναδικό ζητούμενο ποσό στη σελίδα.',
  checkReceipt: 'Έλεγχος απόδειξης',
  checkingCard: 'Έλεγχος στοιχείων και παγίδων…',
  cardFailed: 'Δεν ήταν δυνατός ο αυτόματος έλεγχος. Ελέγξτε την πρωτότυπη σελίδα.',
  skippedCapNote: (limit) => `Δεν ελέγχθηκε ακόμη. Το Owly ελέγχει πρώτα τα ${limit} πιο επείγοντα έγγραφα.`,
  hostileWarning: 'Εντοπίστηκαν ύποπτες οδηγίες — ελέγξτε προσεκτικά',
  blockedTitle: 'Μην πληρώσετε ούτε τηλεφωνήσετε βάσει αυτού του εγγράφου',
  blockedBody: 'Το Owly βρήκε προειδοποίηση ασφαλείας ή κρυφές οδηγίες σε αυτή τη σελίδα. Ανοίξτε την κάρτα για να δείτε τις γραμμές.',
  unverifiedNote: 'Ελέγξτε την κάρτα με έναν άνθρωπο πριν ενεργήσετε.',
  trapsCount: (n) => `${n} ${n === 1 ? 'προειδοποίηση' : 'προειδοποιήσεις'} προς έλεγχο`,
  deadlineLabel: 'Προθεσμία',
  amountLabel: 'Ποσό',
  requestedLabel: 'Ζητούμενο ποσό',
  fromLabel: 'Από',
  actionableHeading: 'Χρειάζονται την προσοχή σας',
  informationalHeading: 'Για το αρχείο σας',
  ignoredToggle: (count) => `${count} ${count === 1 ? 'περιττή σελίδα' : 'περιττές σελίδες'}: εξώφυλλα, κενές, διαφημίσεις`,
  noUrgentBody: 'Τίποτα εδώ δεν ζητά πληρωμή ή ενέργεια. Κάθε έγγραφο συνοψίζεται παρακάτω.',
  noDocumentsBody: 'Όλες οι σελίδες ήταν περιττές: εξώφυλλα, κενές σελίδες ή διαφημίσεις.',
  tryAgain: 'Έναρξη νέου ελέγχου',
  photoLabel: (n) => `Φωτογραφία ${n}`,
  partLabel: (range, multi) => (multi ? `Μέρη ${range}` : `Μέρος ${range}`),
  factPage: (page) => `σελ. ${page}`,
  summarizing: 'Σύνοψη…',
  summaryFailed: 'Η σύνοψη και ο έλεγχος για απάτη δεν είναι διαθέσιμα. Δείτε τις αρχικές σελίδες ή δοκιμάστε ξανά.',
  notSummarizedNote: (limit) => `Χωρίς σύνοψη. Το Owly συνοψίζει τα πρώτα ${limit} έγγραφα.`,
  keyPointsTitle: 'Βασικά σημεία',
  pagesToggle: (n) => `Σελίδα προς σελίδα (${n})`,
  noPageSummary: 'Δεν υπάρχει σύνοψη για αυτή τη σελίδα.',
  scamLabel: 'Μοιάζει με απάτη',
  cautionLabel: 'Ελέγξτε προσεκτικά',
  riskReasonsTitle: 'Γιατί το Owly είναι επιφυλακτικό',
  scamBannerTitle: (n) => (n === 1 ? '1 έγγραφο μοιάζει με απάτη' : `${n} έγγραφα μοιάζουν με απάτη`),
  scamBannerBody: 'Μην πληρώσετε, τηλεφωνήσετε ή απαντήσετε βάσει αυτού πριν το επιβεβαιώσετε με τον αποστολέα σε αριθμό που ήδη εμπιστεύεστε.',
  errorText: (e) => {
    switch (e.code) {
      case 'too_many_pdf_pages':
        return { message: `Αυτό το PDF έχει ${e.actual} σελίδες. Η ανάγνωση στοίβας δέχεται έως ${e.limit}.`, recovery: [`Χωρίστε το PDF σε τμήματα έως ${e.limit} σελίδων και δοκιμάστε ξανά.`] };
      case 'text_too_long':
        return { message: `Το κείμενο αντιστοιχεί σε περίπου ${e.actual} σελίδες. Το Owly διαβάζει έως ${e.limit} σελίδες επικολλημένου κειμένου.`, recovery: ['Επικολλήστε το κείμενο σε μικρότερα τμήματα και δοκιμάστε ξανά.'] };
      case 'too_many_images':
        return { message: `Επιλέξατε ${e.actual} φωτογραφίες. Η ανάγνωση στοίβας δέχεται έως ${e.limit} μαζί.`, recovery: [`Επιλέξτε έως ${e.limit} φωτογραφίες και δοκιμάστε ξανά.`] };
      case 'invalid_file':
        return e.limit
          ? { message: `Αυτό το PDF είναι ${e.actual} MB. Η ανάγνωση στοίβας δέχεται PDF έως ${e.limit} MB.`, recovery: ['Χωρίστε το PDF σε μικρότερα τμήματα και δοκιμάστε ξανά.'] }
          : { message: 'Το Owly δεν μπόρεσε να χρησιμοποιήσει αυτό το αρχείο. Τίποτα δεν μαντεύτηκε.', recovery: ['Επιλέξτε ένα PDF ή 1 έως 12 φωτογραφίες JPEG ή PNG.'] };
      case 'rate_limited':
        return { message: 'Το Owly διαβάζει πολλές επιστολές από αυτή τη σύνδεση, οπότε δεν διαβάστηκε τίποτα. Τίποτα δεν μαντεύτηκε.', recovery: ['Περιμένετε ένα λεπτό και δοκιμάστε ξανά.', 'Ή χρησιμοποιήστε μία από τις επιστολές-δείγματα.'] };
      case 'live_disabled':
        return { message: 'Η ζωντανή ανάγνωση δεν είναι ενεργή σε αυτό το αντίγραφο του Owly. Τίποτα δεν μαντεύτηκε.', recovery: ['Ή χρησιμοποιήστε μία από τις επιστολές-δείγματα.'] };
      case 'classify_failed':
        return { message: 'Το Owly δεν μπόρεσε να ταξινομήσει αυτές τις σελίδες αυτή τη στιγμή. Τίποτα δεν μαντεύτηκε.', recovery: ['Δοκιμάστε ξανά σε λίγο.', 'Ή ανεβάστε μία μόνο επιστολή.'] };
      case 'read_failed':
        return { message: 'Ο browser σας δεν μπόρεσε να διαβάσει αυτό το αρχείο. Τίποτα δεν μαντεύτηκε.', recovery: ['Ελέγξτε ότι το PDF δεν έχει κωδικό και δεν είναι κατεστραμμένο.', 'Ή ανεβάστε καθαρές φωτογραφίες JPEG/PNG.'] };
      case 'cancelled':
        return { message: 'Η ανάγνωση της στοίβας σταμάτησε. Τίποτα δεν μαντεύτηκε.', recovery: ['Ρίξτε ξανά το PDF ή τις φωτογραφίες όταν είστε έτοιμοι.'] };
    }
  },
  intakeDropCta: 'Επιλέξτε μία ή περισσότερες φωτογραφίες ή ένα PDF',
  intakeDropHint: 'ή σύρετέ τα εδώ · έως 60 σελίδες PDF ή 12 φωτογραφίες JPEG/PNG',
  intakePdfBtn: 'Ανέβασμα PDF',
  intakeMixError: 'Σύρετε είτε ένα PDF (έως 60 σελίδες) είτε έως 12 φωτογραφίες JPEG/PNG κάθε φορά.',
  intakeCapImagesError: (actual, limit) => `Επιλέξατε ${actual} φωτογραφίες. Ο αναγνώστης δέχεται έως ${limit} φωτογραφίες κάθε φορά.`,
  intakeCapPdfHint: 'PDF έως 60 σελίδων διαβάζονται απευθείας στον περιηγητή σας.',
};

export const STACK_COPY: Record<CardLanguage, StackCopy> = { en: EN, es: ES, el: EL };
