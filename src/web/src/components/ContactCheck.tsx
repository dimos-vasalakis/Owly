import { useId } from 'react';
import { compareDemoContact } from '../lib/contact-check';
import type { CheckedContact } from '../lib/types';
import './ContactCheck.css';

export function ContactCheck({
  contact,
  issuerKey,
  onShowInLetter,
  active = false,
}: {
  contact?: CheckedContact;
  issuerKey?: string;
  onShowInLetter?: () => void;
  active?: boolean;
}) {
  const title = useId();
  const comparison = compareDemoContact(contact, issuerKey);
  return (
    <section className="contact-check" aria-labelledby={title} data-contact-status={comparison.status}>
      <h2 id={title}>Contact comparison</h2>
      <p><strong>{comparison.label}</strong> — {comparison.guidance}</p>
      <dl className="contact-check__numbers">
        <div>
          <dt>Printed on this letter</dt>
          <dd>{comparison.printed ?? 'Not confirmed'}</dd>
        </div>
        <div>
          <dt>Fictional reference directory</dt>
          <dd>{comparison.reference?.display ?? 'No reference selected'}</dd>
          {comparison.reference ? <dd>{comparison.reference.issuer} (fictional)</dd> : null}
        </div>
      </dl>
      {contact && onShowInLetter ? (
        <button type="button" className="source-btn" aria-pressed={active} onClick={onShowInLetter}>
          {active ? 'Showing printed number in letter' : 'Found in letter — printed phone number'}
        </button>
      ) : null}
    </section>
  );
}
