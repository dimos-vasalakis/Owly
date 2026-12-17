/**
 * Fixed comparison copy in English, Spanish and Greek (Decision 0005, upgrade 3).
 *
 * Same rule as `ui-copy.ts`: every sentence comes from this table, never from a
 * model. Printed values (references, amounts) are inserted exactly as read and
 * never translated, reformatted or re-typed. The reconciliation reply itself is
 * not covered here; it stays in English, the issuer's language.
 */
import type { CardLanguage } from '../card-translation.ts';
import type { CaseDocument, CaseFinding, CaseVerdict } from './types.ts';
import type { TriageEvaluation, TriageOutcome } from './triage.ts';

export const TRIAGE_EXPLANATION_CODES = [
  'reading',
  'match',
  'ambiguous_match',
  'right_digits_wrong_field',
  'same_amount_different_reference',
  'reference_mismatch',
  'amount_mismatch',
  'currency_mismatch',
  'party_mismatch',
  'status_not_completed',
  'paid_after_notice',
  'reference_missing',
  'amount_missing',
  'party_missing',
  'status_missing',
  'dates_missing',
  'needs_bill',
  'not_enough',
  'hostile',
  'wrong_role',
  'duplicate_image',
  'contradiction',
  'read_failed',
] as const;
export type TriageExplanationCode = (typeof TRIAGE_EXPLANATION_CODES)[number];

/** Language-neutral explanation. `values` hold printed tokens, verbatim. */
export interface TriageExplanation {
  code: TriageExplanationCode;
  values: { bill?: string; receipt?: string; position?: number };
}

interface ExplanationCopy {
  title: string;
  detail: (v: TriageExplanation['values']) => string;
}

export interface CaseCopy {
  switcherLabel: string;
  stackTitle: string;
  stackHint: string;
  replyLanguageNote: string;
  bottomLine: string;
  outcome: Record<TriageOutcome, string>;
  verdict: Record<CaseVerdict, string>;
  explanation: Record<TriageExplanationCode, ExplanationCopy>;
  checklistTitle: string;
  checklist: Record<Exclude<TriageOutcome, 'reading'>, string[]>;
  overflow: (dropped: number, max: number) => string;
  actions: {
    compare: (n: number) => string;
    comparing: (n: number) => string;
    replace: string;
    retry: string;
    remove: string;
    add: string;
    receipt: (n: number) => string;
  };
}

const EN: CaseCopy = {
  switcherLabel: 'Explanation language',
  stackTitle: 'Your receipts',
  stackHint: 'Add up to 5 receipts. Each one is checked against this notice on its own.',
  replyLanguageNote: 'The reply to the issuer stays in English, the language of the notice.',
  bottomLine: 'Only the issuer can confirm your balance.',
  outcome: {
    reading: 'Reading…',
    match: 'Matches',
    conflict: 'Does not match',
    insufficient: 'Can’t tell yet',
    blocked: 'Blocked',
  },
  verdict: {
    needs_documents: 'Add the notice and a receipt to compare.',
    blocked: 'One document was blocked.',
    conflict: 'This receipt does not match this notice.',
    insufficient: 'Not enough clear evidence to decide.',
    chronology_blocked: 'This receipt is not dated before the notice.',
    match_ready: 'The details match. Was it credited?',
  },
  explanation: {
    reading: { title: 'Reading', detail: () => 'This receipt is still being read.' },
    match: { title: 'All details match', detail: () => 'Reference, amount, payee, status and date all line up with the notice.' },
    ambiguous_match: { title: 'More than one receipt matches', detail: () => 'Keep only the receipt you used for this payment. PlainPaper drafts a reply only for one.' },
    right_digits_wrong_field: { title: 'Right digits, wrong field', detail: (v) => `${v.bill} is on this receipt, but only as the bank’s transaction ID, not as the payment reference.` },
    same_amount_different_reference: { title: 'Same amount, different payment reference', detail: (v) => `The notice says ${v.bill}. This receipt says ${v.receipt}. They first differ at character ${v.position}.` },
    reference_mismatch: { title: 'Different payment reference', detail: (v) => `The notice says ${v.bill}. This receipt says ${v.receipt}. They first differ at character ${v.position}.` },
    amount_mismatch: { title: 'Different amount', detail: () => 'The amount paid is not the amount on the notice. Receipts are never added together.' },
    currency_mismatch: { title: 'Different currency', detail: () => 'This receipt is in a different currency from the notice.' },
    party_mismatch: { title: 'Paid to someone else', detail: () => 'The payee on this receipt is not the issuer of the notice.' },
    status_not_completed: { title: 'Payment not completed', detail: () => 'This receipt does not show a completed transfer.' },
    paid_after_notice: { title: 'Dated on or after the notice', detail: () => 'This receipt cannot show you paid before the notice was issued.' },
    reference_missing: { title: 'Cropped or missing reference', detail: () => 'The payment reference cannot be read. Retake the photo with it visible.' },
    amount_missing: { title: 'Amount unclear', detail: () => 'Retake the photo with the full amount and currency visible.' },
    party_missing: { title: 'Names unclear', detail: () => 'Retake the photo with the payee and payer names visible.' },
    status_missing: { title: 'Status unclear', detail: () => 'Retake the photo with the payment status visible.' },
    dates_missing: { title: 'Dates unclear', detail: () => 'Retake the photo with the dates visible.' },
    needs_bill: { title: 'Notice needed', detail: () => 'Add the notice first, then each receipt is checked against it.' },
    not_enough: { title: 'Not enough evidence', detail: () => 'Some required lines could not be confirmed.' },
    hostile: { title: 'Hidden instructions', detail: () => 'This page contains text aimed at an AI system, so none of its fields are trusted.' },
    wrong_role: { title: 'Not a receipt', detail: () => 'This page does not look like a payment receipt.' },
    duplicate_image: { title: 'Same image twice', detail: () => 'This exact image is already in the stack, so it is not counted again.' },
    contradiction: { title: 'Contradicts itself', detail: () => 'This page prints conflicting values for the same detail.' },
    read_failed: { title: 'Could not read', detail: () => 'Retry, or replace it with a clearer photo.' },
  },
  overflow: (d, max) => `${d} more ${d === 1 ? 'photo was' : 'photos were'} not added. The stack holds ${max}.`,
  actions: {
    compare: (n) => `Compare receipt ${n}`,
    comparing: (n) => `Comparing receipt ${n}`,
    replace: 'Replace',
    retry: 'Retry',
    remove: 'Remove',
    add: 'Add receipts',
    receipt: (n) => `receipt ${n}`,
  },
  checklistTitle: 'What to do',
  checklist: {
    match: [
      'Keep the notice and this receipt together.',
      'Review the reply, then copy or print it.',
      'Ask the issuer to confirm the payment was credited.',
    ],
    conflict: [
      'Check whether another receipt matches this notice.',
      'Compare the highlighted lines on the original paper.',
      'Do not pay twice before asking the issuer.',
    ],
    insufficient: [
      'Retake the photo with the whole page in view.',
      'Make sure the reference, amount and dates are readable.',
    ],
    blocked: [
      'Remove this page from the stack.',
      'Add an ordinary photo of the receipt instead.',
    ],
  },
};

const ES: CaseCopy = {
  switcherLabel: 'Idioma de la explicación',
  stackTitle: 'Tus recibos',
  stackHint: 'Añade hasta 5 recibos. Cada uno se compara con este aviso por separado.',
  replyLanguageNote: 'La respuesta al emisor sigue en inglés, el idioma del aviso.',
  bottomLine: 'Solo el emisor puede confirmar tu saldo.',
  outcome: {
    reading: 'Leyendo…',
    match: 'Coincide',
    conflict: 'No coincide',
    insufficient: 'Aún no se sabe',
    blocked: 'Bloqueado',
  },
  verdict: {
    needs_documents: 'Añade el aviso y un recibo para comparar.',
    blocked: 'Se bloqueó un documento.',
    conflict: 'Este recibo no corresponde a este aviso.',
    insufficient: 'No hay pruebas claras suficientes para decidir.',
    chronology_blocked: 'Este recibo no tiene fecha anterior al aviso.',
    match_ready: 'Los datos coinciden. ¿Se abonó el pago?',
  },
  explanation: {
    reading: { title: 'Leyendo', detail: () => 'Este recibo todavía se está leyendo.' },
    match: { title: 'Todos los datos coinciden', detail: () => 'Referencia, importe, beneficiario, estado y fecha coinciden con el aviso.' },
    ambiguous_match: { title: 'Coincide más de un recibo', detail: () => 'Deja solo el recibo que usaste para este pago. PlainPaper redacta una respuesta solo para uno.' },
    right_digits_wrong_field: { title: 'Dígitos correctos, campo equivocado', detail: (v) => `${v.bill} aparece en este recibo, pero solo como ID de transacción del banco, no como referencia de pago.` },
    same_amount_different_reference: { title: 'Mismo importe, distinta referencia de pago', detail: (v) => `El aviso dice ${v.bill}. Este recibo dice ${v.receipt}. Difieren por primera vez en el carácter ${v.position}.` },
    reference_mismatch: { title: 'Referencia de pago distinta', detail: (v) => `El aviso dice ${v.bill}. Este recibo dice ${v.receipt}. Difieren por primera vez en el carácter ${v.position}.` },
    amount_mismatch: { title: 'Importe distinto', detail: () => 'El importe pagado no es el del aviso. Los recibos nunca se suman.' },
    currency_mismatch: { title: 'Moneda distinta', detail: () => 'Este recibo está en una moneda distinta a la del aviso.' },
    party_mismatch: { title: 'Pagado a otra persona', detail: () => 'El beneficiario de este recibo no es el emisor del aviso.' },
    status_not_completed: { title: 'Pago no completado', detail: () => 'Este recibo no muestra una transferencia completada.' },
    paid_after_notice: { title: 'Fecha igual o posterior al aviso', detail: () => 'Este recibo no puede demostrar que pagaste antes de que se emitiera el aviso.' },
    reference_missing: { title: 'Referencia recortada o ausente', detail: () => 'No se puede leer la referencia de pago. Repite la foto con la referencia visible.' },
    amount_missing: { title: 'Importe poco claro', detail: () => 'Repite la foto con el importe completo y la moneda visibles.' },
    party_missing: { title: 'Nombres poco claros', detail: () => 'Repite la foto con los nombres del beneficiario y del pagador visibles.' },
    status_missing: { title: 'Estado poco claro', detail: () => 'Repite la foto con el estado del pago visible.' },
    dates_missing: { title: 'Fechas poco claras', detail: () => 'Repite la foto con las fechas visibles.' },
    needs_bill: { title: 'Falta el aviso', detail: () => 'Añade primero el aviso; después cada recibo se compara con él.' },
    not_enough: { title: 'Pruebas insuficientes', detail: () => 'No se pudieron confirmar algunas líneas necesarias.' },
    hostile: { title: 'Instrucciones ocultas', detail: () => 'Esta página contiene texto dirigido a un sistema de IA, así que no se confía en ninguno de sus datos.' },
    wrong_role: { title: 'No es un recibo', detail: () => 'Esta página no parece un recibo de pago.' },
    duplicate_image: { title: 'La misma imagen dos veces', detail: () => 'Esta imagen exacta ya está en la pila, así que no se cuenta de nuevo.' },
    contradiction: { title: 'Se contradice', detail: () => 'Esta página imprime valores distintos para el mismo dato.' },
    read_failed: { title: 'No se pudo leer', detail: () => 'Reinténtalo o cámbiala por una foto más clara.' },
  },
  overflow: (d, max) => `${d} ${d === 1 ? 'foto no se añadió' : 'fotos no se añadieron'}. La pila admite ${max}.`,
  actions: {
    compare: (n) => `Comparar recibo ${n}`,
    comparing: (n) => `Comparando recibo ${n}`,
    replace: 'Cambiar',
    retry: 'Reintentar',
    remove: 'Quitar',
    add: 'Añadir recibos',
    receipt: (n) => `recibo ${n}`,
  },
  checklistTitle: 'Qué hacer',
  checklist: {
    match: [
      'Guarda juntos el aviso y este recibo.',
      'Revisa la respuesta y luego cópiala o imprímela.',
      'Pide al emisor que confirme que el pago se abonó.',
    ],
    conflict: [
      'Comprueba si otro recibo corresponde a este aviso.',
      'Compara las líneas resaltadas en el papel original.',
      'No pagues dos veces sin preguntar antes al emisor.',
    ],
    insufficient: [
      'Repite la foto con toda la página a la vista.',
      'Asegúrate de que la referencia, el importe y las fechas se lean.',
    ],
    blocked: [
      'Quita esta página de la pila.',
      'Añade en su lugar una foto normal del recibo.',
    ],
  },
};

const EL: CaseCopy = {
  switcherLabel: 'Γλώσσα εξήγησης',
  stackTitle: 'Οι αποδείξεις σας',
  stackHint: 'Προσθέστε έως 5 αποδείξεις. Η καθεμία ελέγχεται χωριστά με αυτή την ειδοποίηση.',
  replyLanguageNote: 'Η απάντηση προς τον εκδότη μένει στα αγγλικά, τη γλώσσα της ειδοποίησης.',
  bottomLine: 'Μόνο ο εκδότης μπορεί να επιβεβαιώσει το υπόλοιπό σας.',
  outcome: {
    reading: 'Ανάγνωση…',
    match: 'Ταιριάζει',
    conflict: 'Δεν ταιριάζει',
    insufficient: 'Δεν είναι σαφές ακόμα',
    blocked: 'Μπλοκαρίστηκε',
  },
  verdict: {
    needs_documents: 'Προσθέστε την ειδοποίηση και μια απόδειξη για σύγκριση.',
    blocked: 'Ένα έγγραφο μπλοκαρίστηκε.',
    conflict: 'Αυτή η απόδειξη δεν αντιστοιχεί σε αυτή την ειδοποίηση.',
    insufficient: 'Δεν υπάρχουν αρκετά σαφή στοιχεία για απόφαση.',
    chronology_blocked: 'Αυτή η απόδειξη δεν έχει ημερομηνία πριν από την ειδοποίηση.',
    match_ready: 'Τα στοιχεία ταιριάζουν. Πιστώθηκε η πληρωμή;',
  },
  explanation: {
    reading: { title: 'Ανάγνωση', detail: () => 'Αυτή η απόδειξη διαβάζεται ακόμα.' },
    match: { title: 'Όλα τα στοιχεία ταιριάζουν', detail: () => 'Κωδικός, ποσό, δικαιούχος, κατάσταση και ημερομηνία συμφωνούν με την ειδοποίηση.' },
    ambiguous_match: { title: 'Ταιριάζουν περισσότερες από μία αποδείξεις', detail: () => 'Κρατήστε μόνο την απόδειξη αυτής της πληρωμής. Το PlainPaper συντάσσει απάντηση μόνο για μία.' },
    right_digits_wrong_field: { title: 'Σωστά ψηφία, λάθος πεδίο', detail: (v) => `Το ${v.bill} υπάρχει σε αυτή την απόδειξη, αλλά μόνο ως αριθμός συναλλαγής της τράπεζας, όχι ως κωδικός πληρωμής.` },
    same_amount_different_reference: { title: 'Ίδιο ποσό, διαφορετικός κωδικός πληρωμής', detail: (v) => `Η ειδοποίηση γράφει ${v.bill}. Η απόδειξη γράφει ${v.receipt}. Διαφέρουν πρώτη φορά στον χαρακτήρα ${v.position}.` },
    reference_mismatch: { title: 'Διαφορετικός κωδικός πληρωμής', detail: (v) => `Η ειδοποίηση γράφει ${v.bill}. Η απόδειξη γράφει ${v.receipt}. Διαφέρουν πρώτη φορά στον χαρακτήρα ${v.position}.` },
    amount_mismatch: { title: 'Διαφορετικό ποσό', detail: () => 'Το ποσό που πληρώθηκε δεν είναι το ποσό της ειδοποίησης. Οι αποδείξεις δεν αθροίζονται ποτέ.' },
    currency_mismatch: { title: 'Διαφορετικό νόμισμα', detail: () => 'Αυτή η απόδειξη είναι σε άλλο νόμισμα από την ειδοποίηση.' },
    party_mismatch: { title: 'Πληρώθηκε σε άλλον', detail: () => 'Ο δικαιούχος αυτής της απόδειξης δεν είναι ο εκδότης της ειδοποίησης.' },
    status_not_completed: { title: 'Η πληρωμή δεν ολοκληρώθηκε', detail: () => 'Αυτή η απόδειξη δεν δείχνει ολοκληρωμένη μεταφορά.' },
    paid_after_notice: { title: 'Ημερομηνία ίδια ή μετά την ειδοποίηση', detail: () => 'Αυτή η απόδειξη δεν μπορεί να δείξει ότι πληρώσατε πριν εκδοθεί η ειδοποίηση.' },
    reference_missing: { title: 'Κομμένος ή ελλιπής κωδικός', detail: () => 'Ο κωδικός πληρωμής δεν διαβάζεται. Τραβήξτε ξανά τη φωτογραφία με τον κωδικό ορατό.' },
    amount_missing: { title: 'Ασαφές ποσό', detail: () => 'Τραβήξτε ξανά τη φωτογραφία με ολόκληρο το ποσό και το νόμισμα ορατά.' },
    party_missing: { title: 'Ασαφή ονόματα', detail: () => 'Τραβήξτε ξανά τη φωτογραφία με τα ονόματα δικαιούχου και πληρωτή ορατά.' },
    status_missing: { title: 'Ασαφής κατάσταση', detail: () => 'Τραβήξτε ξανά τη φωτογραφία με την κατάσταση πληρωμής ορατή.' },
    dates_missing: { title: 'Ασαφείς ημερομηνίες', detail: () => 'Τραβήξτε ξανά τη φωτογραφία με τις ημερομηνίες ορατές.' },
    needs_bill: { title: 'Χρειάζεται η ειδοποίηση', detail: () => 'Προσθέστε πρώτα την ειδοποίηση· μετά κάθε απόδειξη ελέγχεται με αυτήν.' },
    not_enough: { title: 'Ανεπαρκή στοιχεία', detail: () => 'Κάποιες απαραίτητες γραμμές δεν επιβεβαιώθηκαν.' },
    hostile: { title: 'Κρυφές οδηγίες', detail: () => 'Η σελίδα περιέχει κείμενο που απευθύνεται σε σύστημα ΤΝ, οπότε κανένα στοιχείο της δεν θεωρείται αξιόπιστο.' },
    wrong_role: { title: 'Δεν είναι απόδειξη', detail: () => 'Αυτή η σελίδα δεν μοιάζει με απόδειξη πληρωμής.' },
    duplicate_image: { title: 'Η ίδια εικόνα δύο φορές', detail: () => 'Αυτή ακριβώς η εικόνα υπάρχει ήδη στη στοίβα και δεν μετράει ξανά.' },
    contradiction: { title: 'Αντιφάσκει', detail: () => 'Η σελίδα τυπώνει διαφορετικές τιμές για το ίδιο στοιχείο.' },
    read_failed: { title: 'Δεν διαβάστηκε', detail: () => 'Δοκιμάστε ξανά ή αντικαταστήστε τη με πιο καθαρή φωτογραφία.' },
  },
  overflow: (d, max) => `${d} ${d === 1 ? 'φωτογραφία δεν προστέθηκε' : 'φωτογραφίες δεν προστέθηκαν'}. Η στοίβα χωράει ${max}.`,
  actions: {
    compare: (n) => `Σύγκριση απόδειξης ${n}`,
    comparing: (n) => `Συγκρίνεται η απόδειξη ${n}`,
    replace: 'Αντικατάσταση',
    retry: 'Ξανά',
    remove: 'Αφαίρεση',
    add: 'Προσθήκη αποδείξεων',
    receipt: (n) => `απόδειξη ${n}`,
  },
  checklistTitle: 'Τι να κάνετε',
  checklist: {
    match: [
      'Κρατήστε μαζί την ειδοποίηση και αυτή την απόδειξη.',
      'Ελέγξτε την απάντηση και μετά αντιγράψτε ή εκτυπώστε τη.',
      'Ζητήστε από τον εκδότη να επιβεβαιώσει ότι η πληρωμή πιστώθηκε.',
    ],
    conflict: [
      'Ελέγξτε αν κάποια άλλη απόδειξη αντιστοιχεί σε αυτή την ειδοποίηση.',
      'Συγκρίνετε τις επισημασμένες γραμμές στο αρχικό χαρτί.',
      'Μην πληρώσετε δεύτερη φορά πριν ρωτήσετε τον εκδότη.',
    ],
    insufficient: [
      'Τραβήξτε ξανά τη φωτογραφία με όλη τη σελίδα ορατή.',
      'Βεβαιωθείτε ότι κωδικός, ποσό και ημερομηνίες διαβάζονται.',
    ],
    blocked: [
      'Αφαιρέστε αυτή τη σελίδα από τη στοίβα.',
      'Προσθέστε στη θέση της μια κανονική φωτογραφία της απόδειξης.',
    ],
  },
};

export const CASE_COPY: Record<CardLanguage, CaseCopy> = { en: EN, es: ES, el: EL };

const BLOCKED_CODES: Partial<Record<CaseFinding['ruleId'], TriageExplanationCode>> = {
  'document.hostile': 'hostile',
  'document.wrong_role': 'wrong_role',
  'document.duplicate_bytes': 'duplicate_image',
  'document.internal_contradiction': 'contradiction',
  'document.failed': 'read_failed',
  'document.pending': 'reading',
};

const GAP_CODES: Array<[CaseFinding['ruleId'], TriageExplanationCode]> = [
  ['triage.ambiguous_match', 'ambiguous_match'],
  ['documents.missing', 'needs_bill'],
  ['field.reference_insufficient', 'reference_missing'],
  ['field.status_not_completed', 'status_not_completed'],
  ['field.status_insufficient', 'status_missing'],
  ['field.amount_insufficient', 'amount_missing'],
  ['field.party_insufficient', 'party_missing'],
  ['field.chronology_insufficient', 'dates_missing'],
  ['field.chronology_same_or_later', 'paid_after_notice'],
];

/** True when the receipt prints the bill's reference only as a transaction ID. */
function isRightDigitsWrongField(finding: CaseFinding, receipt: CaseDocument | null): boolean {
  if (!finding.diff || !receipt) return false;
  const billValue = finding.diff.billValue;
  return receipt.facts.some(
    (fact) =>
      fact.field === 'transaction_id' &&
      fact.status === 'anchored' &&
      fact.anchor !== null &&
      fact.typedValue?.kind === 'reference' &&
      fact.typedValue.verbatim === billValue,
  );
}

/**
 * Pick the one explanation that best tells a person why this receipt landed
 * where it did. Pure; values are copied from the finding diff unchanged.
 */
export function explainCandidate(
  evaluation: TriageEvaluation,
  receipt: CaseDocument | null,
): TriageExplanation {
  if (evaluation.outcome === 'reading') return { code: 'reading', values: {} };
  if (evaluation.duplicateOf !== null) return { code: 'duplicate_image', values: {} };
  const result = evaluation.comparison;
  if (!result) return { code: 'not_enough', values: {} };
  const findings = result.findings;
  const has = (ruleId: CaseFinding['ruleId']) => findings.some((f) => f.ruleId === ruleId);

  if (evaluation.outcome === 'match') return { code: 'match', values: {} };

  if (evaluation.outcome === 'blocked') {
    for (const finding of findings) {
      const code = BLOCKED_CODES[finding.ruleId];
      if (code) return { code, values: {} };
    }
    return { code: 'read_failed', values: {} };
  }

  if (evaluation.outcome === 'conflict') {
    const ref = findings.find((f) => f.ruleId === 'field.reference_mismatch');
    if (ref?.diff) {
      const values = {
        bill: ref.diff.billValue,
        receipt: ref.diff.receiptValue,
        position: ref.diff.firstDiffIndex === null ? undefined : ref.diff.firstDiffIndex + 1,
      };
      if (isRightDigitsWrongField(ref, receipt)) return { code: 'right_digits_wrong_field', values };
      if (has('field.amount_match')) return { code: 'same_amount_different_reference', values };
      return { code: 'reference_mismatch', values };
    }
    if (has('field.currency_mismatch')) return { code: 'currency_mismatch', values: {} };
    if (has('field.amount_mismatch')) return { code: 'amount_mismatch', values: {} };
    if (has('field.party_mismatch')) return { code: 'party_mismatch', values: {} };
    return { code: 'not_enough', values: {} };
  }

  for (const [ruleId, code] of GAP_CODES) {
    if (has(ruleId)) return { code, values: {} };
  }
  return { code: 'not_enough', values: {} };
}

export function renderExplanation(
  explanation: TriageExplanation,
  language: CardLanguage,
): { title: string; detail: string } {
  const copy = CASE_COPY[language].explanation[explanation.code];
  return { title: copy.title, detail: copy.detail(explanation.values) };
}
