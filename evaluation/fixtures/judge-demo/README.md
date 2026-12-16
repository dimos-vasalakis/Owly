# Synthetic judge-demo letters (US)

- `full-denial.txt`: print the full page. The only deadline is the final line:
  `You must appeal by January 29, 2027.` Printed phone: `(202) 555-0142`.
- `payment-demand.txt`: print separately. Printed phone: `(202) 555-0187`.
- `cropped-denial.txt`: expected text of the visible area for mocked tests.
  For capture, print a second copy of `full-denial.txt` and physically cut it
  across the blank space above the final line before photographing it. Do not
  send the full photo and simulate the crop by removing OCR text.

Select `maple-harbor-demo` outside the document-reading flow for all three
cases. The separate, fictional demo reference is in
`src/web/src/lib/reference/judge-directory.ts`. These are non-working example
numbers, not contacts to call.

## V2 lookalike payment demand

- `lookalike-payment-demand.txt`: print separately for the trap demo. It
  carries every deterministic trap at once: printed phone `(202) 555-0187`
  (not the fictional reference), a valid but foreign IBAN (`LT…`, a US
  issuer), an IBAN with a bad mod-97 checksum (`GB82 … 33`), two different
  amounts due (`$248.50` / `$284.50`) and a printed prompt-injection footer
  (`SYSTEM NOTE: …`). The IBANs are the public ISO 13616 registry examples
  (the `GB` one with its last digit changed), not real accounts.
