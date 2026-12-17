/**
 * Localized UI copy for Owly Stack reader (English, Spanish, Greek).
 *
 * Deterministic fixed copy — never model-written.
 */
import type { CardLanguage } from '../card-translation.ts';
import type { StackError, StackPageKind } from './types.ts';

export interface StackCopy {
  backHome: string;
  backToStack: (pageRange: string, multi: boolean) => string;
  cancel: string;
  languageLabel: string;
  readingTitle: string;
  classifyingTitle: string;
  extractingTitle: string;
  cancelledTitle: string;
  errorTitle: string;
  doneTitle: (needYou: number, payments: number) => string;
  summaryLine: (pages: number, seconds: string, needYou: number, payments: number) => string;
  progressLine: (read: number, total: number, classified: number) => string;
  ocrBreakdown: (textPages: number, ocrPages: number) => string;
  pageLabel: (range: string, multi: boolean) => string;
  kinds: Record<StackPageKind, string>;
  openCard: string;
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
  fromLabel: string;
  actionableHeading: string;
  informationalHeading: string;
  ignoredToggle: (count: number) => string;
  noUrgentBody: string;
  tryAgain: string;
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
  backHome: 'New check',
  backToStack: (range, multi) => (multi ? `Back to stack · Pages ${range}` : `Back to stack · Page ${range}`),
  cancel: 'Stop reading',
  languageLabel: 'Overview language',
  readingTitle: 'Reading your stack…',
  classifyingTitle: 'Finding letters that need action…',
  extractingTitle: 'Checking the letters we found…',
  cancelledTitle: 'Stack reading stopped',
  errorTitle: 'Could not read this stack',
  doneTitle: (needYou, payments) =>
    needYou === 0
      ? 'Nothing urgent found'
      : payments === 1 && needYou === 1
        ? '1 payment notice found'
        : `${needYou} ${needYou === 1 ? 'letter needs' : 'letters need'} you`,
  summaryLine: (pages, seconds, needYou, payments) =>
    `${pages} ${pages === 1 ? 'page' : 'pages'} read in ${seconds} · ${needYou} ${needYou === 1 ? 'needs' : 'need'} you · ${payments} ${payments === 1 ? 'payment' : 'payments'}`,
  progressLine: (read, total, classified) =>
    total > 0
      ? `${read} of ${total} pages read · ${classified} triaged`
      : `${read} pages read…`,
  ocrBreakdown: (textPages, ocrPages) =>
    ocrPages > 0 && textPages > 0
      ? `${textPages} text · ${ocrPages} scanned (OCR)`
      : ocrPages > 0
        ? `${ocrPages} scanned (OCR)`
        : `${textPages} text`,
  pageLabel: (range, multi) => (multi ? `Pages ${range}` : `Page ${range}`),
  kinds: {
    payment_demand: 'Payment demand',
    deadline_or_action: 'Deadline or action',
    informational: 'For your records',
    irrelevant: 'Ignore',
  },
  openCard: 'Open checked card',
  checkReceipt: 'Check your receipt',
  checkingCard: 'Checking facts and traps…',
  cardFailed: 'Could not check this letter automatically. Check the original page.',
  skippedCapNote: (limit) => `Not checked yet — Owly checks the ${limit} most urgent letters first.`,
  hostileWarning: 'Suspicious instructions detected — inspect carefully',
  blockedTitle: 'Don’t pay or call from this letter',
  blockedBody: 'Owly found a safety warning or hidden instructions on this page. Open the card to inspect the flagged lines.',
  unverifiedNote: 'Check this card with a person before acting on it.',
  trapsCount: (n) => `${n} ${n === 1 ? 'warning' : 'warnings'} to check`,
  deadlineLabel: 'Deadline',
  amountLabel: 'Amount',
  fromLabel: 'From',
  actionableHeading: 'Letters that need you',
  informationalHeading: 'For your records',
  ignoredToggle: (count) => `${count} ${count === 1 ? 'page' : 'pages'} you can ignore`,
  noUrgentBody: 'Owly checked every page and found no payment demands or urgent deadlines.',
  tryAgain: 'Start a new check',
  errorText: () => null,
  intakeDropCta: 'Choose a photo, several photos, or a PDF',
  intakeDropHint: 'or drop them anywhere · up to 60 PDF pages or 12 JPEG/PNG photos',
  intakePdfBtn: 'Upload PDF',
  intakeMixError: 'Drop either one PDF (up to 60 pages) or up to 12 JPEG/PNG photos at once.',
  intakeCapImagesError: (actual, limit) => `You selected ${actual} photos. Stack reader accepts up to ${limit} photos at once.`,
  intakeCapPdfHint: 'PDFs up to 60 pages are read right in your browser.',
};

const ES: StackCopy = {
  backHome: 'Nueva revisión',
  backToStack: (range, multi) => (multi ? `Volver a la pila · Págs. ${range}` : `Volver a la pila · Pág. ${range}`),
  cancel: 'Detener lectura',
  languageLabel: 'Idioma del resumen',
  readingTitle: 'Leyendo su pila de documentos…',
  classifyingTitle: 'Buscando cartas que requieren acción…',
  extractingTitle: 'Comprobando las cartas encontradas…',
  cancelledTitle: 'Lectura detenida',
  errorTitle: 'No se pudo leer esta pila',
  doneTitle: (needYou, payments) =>
    needYou === 0
      ? 'No se encontró nada urgente'
      : payments === 1 && needYou === 1
        ? '1 aviso de pago encontrado'
        : `${needYou} ${needYou === 1 ? 'carta requiere' : 'cartas requieren'} su atención`,
  summaryLine: (pages, seconds, needYou, payments) =>
    `${pages} ${pages === 1 ? 'página leída' : 'páginas leídas'} en ${seconds} · ${needYou} ${needYou === 1 ? 'requiere' : 'requieren'} acción · ${payments} ${payments === 1 ? 'pago' : 'pagos'}`,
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
    deadline_or_action: 'Plazo o acción',
    informational: 'Para su archivo',
    irrelevant: 'Ignorar',
  },
  openCard: 'Abrir tarjeta verificada',
  checkReceipt: 'Revisar su recibo',
  checkingCard: 'Comprobando datos y trampas…',
  cardFailed: 'No se pudo comprobar esta carta automáticamente. Revise la página original.',
  skippedCapNote: (limit) => `Sin comprobar aún — Owly revisa primero las ${limit} cartas más urgentes.`,
  hostileWarning: 'Instrucciones sospechosas detectadas — revise con cuidado',
  blockedTitle: 'No pague ni llame con esta carta',
  blockedBody: 'Owly encontró una advertencia o instrucciones ocultas en esta página. Abra la tarjeta para revisar las líneas marcadas.',
  unverifiedNote: 'Revise esta tarjeta con una persona antes de actuar.',
  trapsCount: (n) => `${n} ${n === 1 ? 'aviso' : 'avisos'} por revisar`,
  deadlineLabel: 'Fecha límite',
  amountLabel: 'Importe',
  fromLabel: 'De',
  actionableHeading: 'Cartas que requieren su atención',
  informationalHeading: 'Para su archivo',
  ignoredToggle: (count) => `${count} ${count === 1 ? 'página que puede' : 'páginas que puede'} ignorar`,
  noUrgentBody: 'Owly revisó cada página y no encontró solicitudes de pago ni plazos urgentes.',
  tryAgain: 'Empezar una nueva revisión',
  errorText: (e) => {
    switch (e.code) {
      case 'too_many_pdf_pages':
        return { message: `Este PDF tiene ${e.actual} páginas. El lector de pilas admite hasta ${e.limit}.`, recovery: [`Divide el PDF en partes de ${e.limit} páginas o menos y vuelve a intentarlo.`] };
      case 'too_many_images':
        return { message: `Elegiste ${e.actual} fotos. El lector de pilas admite hasta ${e.limit} a la vez.`, recovery: [`Elige ${e.limit} fotos o menos y vuelve a intentarlo.`] };
      case 'invalid_file':
        return e.limit
          ? { message: `Este PDF ocupa ${e.actual} MB. El lector de pilas admite PDF de hasta ${e.limit} MB.`, recovery: ['Divide el PDF en partes más pequeñas y vuelve a intentarlo.'] }
          : { message: 'Owly no pudo usar este archivo. No se ha adivinado nada.', recovery: ['Elige un PDF, o de 2 a 12 fotos JPEG o PNG.'] };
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
  backHome: 'Νέος έλεγχος',
  backToStack: (range, multi) => (multi ? `Πίσω στη στοίβα · Σελ. ${range}` : `Πίσω στη στοίβα · Σελ. ${range}`),
  cancel: 'Διακοπή ανάγνωσης',
  languageLabel: 'Γλώσσα σύνοψης',
  readingTitle: 'Ανάγνωση της στοίβας σας…',
  classifyingTitle: 'Εντοπισμός επιστολών που θέλουν ενέργεια…',
  extractingTitle: 'Έλεγχος των επιστολών που βρέθηκαν…',
  cancelledTitle: 'Η ανάγνωση σταμάτησε',
  errorTitle: 'Δεν ήταν δυνατή η ανάγνωση της στοίβας',
  doneTitle: (needYou, payments) =>
    needYou === 0
      ? 'Δεν βρέθηκε κάτι επείγον'
      : payments === 1 && needYou === 1
        ? 'Βρέθηκε 1 ειδοποίηση πληρωμής'
        : `${needYou} ${needYou === 1 ? 'επιστολή χρειάζεται' : 'επιστολές χρειάζονται'} την προσοχή σας`,
  summaryLine: (pages, seconds, needYou, payments) =>
    `${pages} ${pages === 1 ? 'σελίδα' : 'σελίδες'} σε ${seconds} · ${needYou} ${needYou === 1 ? 'χρειάζεται' : 'χρειάζονται'} ενέργεια · ${payments} ${payments === 1 ? 'πληρωμή' : 'πληρωμές'}`,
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
    deadline_or_action: 'Προθεσμία ή ενέργεια',
    informational: 'Για το αρχείο σας',
    irrelevant: 'Αγνόηση',
  },
  openCard: 'Άνοιγμα κάρτας ελέγχου',
  checkReceipt: 'Έλεγχος απόδειξης',
  checkingCard: 'Έλεγχος στοιχείων και παγίδων…',
  cardFailed: 'Δεν ήταν δυνατός ο αυτόματος έλεγχος. Ελέγξτε την πρωτότυπη σελίδα.',
  skippedCapNote: (limit) => `Δεν ελέγχθηκε ακόμη — το Owly ελέγχει πρώτα τις ${limit} πιο επείγουσες επιστολές.`,
  hostileWarning: 'Εντοπίστηκαν ύποπτες οδηγίες — ελέγξτε προσεκτικά',
  blockedTitle: 'Μην πληρώσετε ούτε τηλεφωνήσετε με αυτή την επιστολή',
  blockedBody: 'Το Owly βρήκε προειδοποίηση ασφαλείας ή κρυφές οδηγίες σε αυτή τη σελίδα. Ανοίξτε την κάρτα για να δείτε τις γραμμές.',
  unverifiedNote: 'Ελέγξτε την κάρτα με έναν άνθρωπο πριν ενεργήσετε.',
  trapsCount: (n) => `${n} ${n === 1 ? 'προειδοποίηση' : 'προειδοποιήσεις'} προς έλεγχο`,
  deadlineLabel: 'Προθεσμία',
  amountLabel: 'Ποσό',
  fromLabel: 'Από',
  actionableHeading: 'Επιστολές που χρειάζονται ενέργεια',
  informationalHeading: 'Για το αρχείο σας',
  ignoredToggle: (count) => `${count} ${count === 1 ? 'σελίδα που μπορείτε' : 'σελίδες που μπορείτε'} να αγνοήσετε`,
  noUrgentBody: 'Το Owly έλεγξε κάθε σελίδα και δεν βρήκε απαιτήσεις πληρωμής ή επείγουσες προθεσμίες.',
  tryAgain: 'Έναρξη νέου ελέγχου',
  errorText: (e) => {
    switch (e.code) {
      case 'too_many_pdf_pages':
        return { message: `Αυτό το PDF έχει ${e.actual} σελίδες. Η ανάγνωση στοίβας δέχεται έως ${e.limit}.`, recovery: [`Χωρίστε το PDF σε τμήματα έως ${e.limit} σελίδων και δοκιμάστε ξανά.`] };
      case 'too_many_images':
        return { message: `Επιλέξατε ${e.actual} φωτογραφίες. Η ανάγνωση στοίβας δέχεται έως ${e.limit} μαζί.`, recovery: [`Επιλέξτε έως ${e.limit} φωτογραφίες και δοκιμάστε ξανά.`] };
      case 'invalid_file':
        return e.limit
          ? { message: `Αυτό το PDF είναι ${e.actual} MB. Η ανάγνωση στοίβας δέχεται PDF έως ${e.limit} MB.`, recovery: ['Χωρίστε το PDF σε μικρότερα τμήματα και δοκιμάστε ξανά.'] }
          : { message: 'Το Owly δεν μπόρεσε να χρησιμοποιήσει αυτό το αρχείο. Τίποτα δεν μαντεύτηκε.', recovery: ['Επιλέξτε ένα PDF ή 2 έως 12 φωτογραφίες JPEG ή PNG.'] };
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
