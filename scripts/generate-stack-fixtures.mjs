#!/usr/bin/env node
/**
 * Generate reproducible synthetic demo fixtures for Owly Stack reader using
 * the already-installed Playwright Chromium (zero extra dependencies).
 *
 * Outputs under samples/stack/:
 *   (a) bank-and-terms-30p-text.pdf        30-page text PDF, payment notice on page 17
 *   (b) bank-and-terms-30p-scanned-p17.pdf Same 30 pages, page 17 embedded as a scanned image
 *   (c) photos/                            5 photos: 3 irrelevant + 2 notices (reusing existing samples)
 *   (d) household-paperwork-24p.pdf        24-page bundle: tenancy agreement, bank statement, payment
 *                                          notice (p. 9), terms booklet, parcel-fee scam (p. 16), insurance
 *                                          renewal, energy receipt and statement, plus filler pages.
 *                                          Also copied to app/public/samples/owly-sample-stack.pdf (the demo).
 *
 * Usage: node scripts/generate-stack-fixtures.mjs [--household-only]
 */
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(new URL('../app/package.json', import.meta.url));
const { chromium } = require('playwright');

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const OUT_DIR = resolve(ROOT, 'samples/stack');
const PHOTOS_DIR = resolve(OUT_DIR, 'photos');
const HOUSEHOLD_ONLY = process.argv.includes('--household-only');

const PAGE_CSS = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Georgia, "Times New Roman", serif; color: #111827; background: #fff; }
  .page {
    width: 210mm;
    height: 297mm;
    padding: 20mm 18mm;
    page-break-after: always;
    break-after: page;
    position: relative;
    overflow: hidden;
  }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .eyebrow {
    font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
    font-size: 9pt;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #4b5563;
    margin: 0 0 8px;
  }
  h1 { font-size: 18pt; margin: 0 0 10px; line-height: 1.2; }
  h2 { font-size: 13pt; margin: 16px 0 6px; }
  p { font-size: 10.5pt; line-height: 1.5; margin: 0 0 8px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 9.5pt; font-family: Arial, sans-serif; }
  th, td { border-bottom: 1px solid #d1d5db; padding: 6px 4px; text-align: left; }
  th { background: #f3f4f6; font-weight: 600; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .footer {
    position: absolute;
    left: 18mm;
    right: 18mm;
    bottom: 12mm;
    font-family: Arial, sans-serif;
    font-size: 8.5pt;
    color: #6b7280;
    display: flex;
    justify-content: space-between;
    border-top: 1px solid #e5e7eb;
    padding-top: 6px;
  }
  .notice-box {
    border: 2px solid #111827;
    padding: 18px 20px;
    margin: 18px 0;
    background: #fafafa;
  }
  .notice-line {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 12.5pt;
    line-height: 1.75;
    margin: 2px 0;
  }
  .scanned-wrap {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .scanned-wrap img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
`;

function statementPage(pageNum) {
  const months = ['June 2026', 'July 2026', 'August 2026', 'September 2026', 'October 2026', 'November 2026'];
  const month = months[(pageNum - 1) % months.length];
  const rows = Array.from({ length: 14 }, (_, i) => {
    const day = String(i * 2 + 1).padStart(2, '0');
    const merchants = [
      'Harbor Grocer Market',
      'Metro Transit Pass',
      'Corner Bakery & Coffee',
      'Civic Pharmacy',
      'Bayview Bookshop',
      'Greenline Utility Auto-Debit',
      'Neighborhood Hardware',
    ];
    const m = merchants[(pageNum + i) % merchants.length];
    const amt = (12.4 + ((pageNum * 7 + i * 11) % 65) + 0.15).toFixed(2);
    return `<tr><td>${day} ${month.split(' ')[0]}</td><td>${m} (Card *4821)</td><td class="num">-${amt} EUR</td></tr>`;
  }).join('\n');

  return `
    <section class="page">
      <p class="eyebrow">SYNTHETIC DEMO DOCUMENT · HARBORVIEW BANK</p>
      <h1>Monthly Account Statement — ${month}</h1>
      <p>Account holder: Alex Mercer (Fictional) · Account ending 4821 · Statement for your records only. No payment or reply is required.</p>
      <table>
        <thead><tr><th>Date</th><th>Description</th><th class="num">Amount</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="margin-top:14px;">Closing balance carried forward. All automatic debits completed normally during this period.</p>
      <div class="footer"><span>Harborview Bank · Fictional Statement</span><span>Page ${pageNum} of 30</span></div>
    </section>
  `;
}

function termsPage(pageNum, sectionIndex) {
  const topics = [
    'Definitions and Scope of Standard Account Terms',
    'Electronic Statements and Archival Preferences',
    'Card Replacement and PIN Security Guidance',
    'Domestic Transfer Processing Cut-off Times',
    'International Exchange Rate Calculation Methodology',
    'Interest Calculation on Standard Savings Tiers',
    'Contactless Limits and Mobile Wallet Pairing',
    'Branch Opening Hours and Accessibility Services',
    'Joint Account Signatory Permissions',
    'Inactive Account Archiving Procedures',
    'Fee Schedule Summary for Everyday Banking',
    'ATM Network Partner Disclosures',
    'Data Retention and Privacy Policy Overview',
    'Cookie Preferences for Online Banking Portal',
    'Complaint Escalation and Ombudsman Information',
    'Deposit Protection Scheme General Notice',
    'Changes to Standard Terms Notice Periods',
    'Accessibility Formats (Braille, Large Print, Audio)',
    'Environmental Paper Reduction Commitment',
    'General Contact Directory and Postal Branches',
    'Glossary of Common Banking Terminology',
    'Index of Standard Account Schedules',
    'End of Standard Booklet — Keep for Reference',
  ];
  const topic = topics[sectionIndex % topics.length];
  return `
    <section class="page">
      <p class="eyebrow">SYNTHETIC DEMO DOCUMENT · ACCOUNT TERMS BOOKLET</p>
      <h1>Section ${sectionIndex + 1}. ${topic}</h1>
      <p>This general reference booklet explains standard account terms for Harborview Bank personal accounts. No action is needed from you on this page; keep it for your general records.</p>
      <h2>${sectionIndex + 1}.1 General Information</h2>
      <p>Harborview Bank provides routine monthly account statements electronically and by post according to your communication preferences. Standard terms apply uniformly to all everyday checking accounts unless superseded by a separate written agreement.</p>
      <h2>${sectionIndex + 1}.2 Service Availability and Notices</h2>
      <p>Routine maintenance windows occur on Sundays between 02:00 and 04:00 local time. Card transactions at merchants remain available through offline authorization limits. You do not need to reply to this booklet or submit any forms.</p>
      <h2>${sectionIndex + 1}.3 Record Keeping</h2>
      <p>We recommend storing general booklets separately from individual bills or official correspondence. This fictional section is filler text designed to simulate a long multi-page packet.</p>
      <div class="footer"><span>Harborview Bank · Terms &amp; Conditions Booklet</span><span>Page ${pageNum} of 30</span></div>
    </section>
  `;
}

function paymentNoticeInnerHtml() {
  return `
    <p class="eyebrow">SYNTHETIC DEMO DOCUMENT — FICTIONAL NOTICE</p>
    <h1 style="font-family: Arial, Helvetica, sans-serif; font-size: 22pt; margin-bottom: 6px;">NORTH QUAY HOUSING</h1>
    <h2 style="font-family: Arial, Helvetica, sans-serif; font-size: 16pt; margin: 0 0 18px; letter-spacing: 0.04em;">FINAL PAYMENT NOTICE</h2>
    <div class="notice-box">
      <p class="notice-line"><strong>Notice ID:</strong> NQH-2026-99104</p>
      <p class="notice-line"><strong>Issued:</strong> 14 Dec 2026</p>
      <p class="notice-line"><strong>Due date:</strong> 18 Jan 2027</p>
      <p class="notice-line"><strong>Amount requested:</strong> EUR 1,240.00</p>
      <p class="notice-line"><strong>Payment reference:</strong> 842719</p>
    </div>
    <p class="notice-line">Our records show an unpaid balance of EUR 1,240.00 for your quarterly housing service charge.</p>
    <p class="notice-line">Please pay EUR 1,240.00 on or before 18 Jan 2027 using payment reference 842719, or send proof of payment if you have already paid.</p>
    <p class="notice-line">If payment or proof is not received by 18 Jan 2027, a late administration fee of EUR 45.00 may be added and collection action may begin.</p>
    <p class="notice-line">Please quote the payment reference in any enquiry.</p>
  `;
}

function build30PageHtml(scannedPage17DataUrl = null) {
  const pages = [];
  let sectionIdx = 0;
  for (let p = 1; p <= 30; p++) {
    if (p <= 6) {
      pages.push(statementPage(p));
    } else if (p === 17) {
      if (scannedPage17DataUrl) {
        pages.push(`<section class="page" style="padding:0;"><div class="scanned-wrap"><img src="${scannedPage17DataUrl}" alt="" /></div></section>`);
      } else {
        pages.push(`
          <section class="page">
            ${paymentNoticeInnerHtml()}
            <div class="footer"><span>North Quay Housing · Fictional Notice</span><span>Page 17 of 30</span></div>
          </section>
        `);
      }
    } else {
      pages.push(termsPage(p, sectionIdx++));
    }
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${PAGE_CSS}</style></head><body>${pages.join('\n')}</body></html>`;
}


/* ---------------- (d) 24-page household bundle ---------------- */

const HH_TOTAL = 24;
const hhFooter = (left, n) => `<div class="footer"><span>${left}</span><span>Page ${n} of ${HH_TOTAL}</span></div>`;

function hhCover(n) {
  return `<section class="page">
    <p class="eyebrow">SYNTHETIC DEMO DOCUMENT</p>
    <h1 style="margin-top:80mm;text-align:center;font-size:26pt;">Household paperwork</h1>
    <p style="text-align:center;">Scanned bundle · January 2027 · Alex Mercer (fictional)</p>
    ${hhFooter('Scan cover sheet', n)}</section>`;
}

function hhTenancy(n, part) {
  const head = `<p class="eyebrow">SYNTHETIC DEMO DOCUMENT · HARBOUR ROW LETTINGS</p>
    <p><strong>Tenancy ref:</strong> HRL-2027-0412</p>`;
  const bodies = [
    `<h1>Residential Tenancy Agreement</h1>
     <p>This agreement is made between Harbour Row Lettings Ltd (the Landlord) and Alex Mercer (the Tenant) for Flat 2, 4 Harbour Row, Dublin 2.</p>
     <h2>1. Term</h2>
     <p>The tenancy starts on 1 Feb 2027 and runs for a fixed term of 12 months, ending on 31 Jan 2028.</p>
     <h2>2. Use of the property</h2>
     <p>The property is let as a private home for the Tenant only. Subletting needs the Landlord's written consent.</p>`,
    `<h1>Residential Tenancy Agreement (continued)</h1>
     <h2>3. Rent</h2>
     <p>Monthly rent: EUR 1,100.00, payable in advance on the 1st day of each month by standing order.</p>
     <h2>4. Deposit</h2>
     <p>Security deposit: EUR 2,200.00, held with the Residential Tenancies Board and returned within 10 days of the end of the tenancy, less any agreed deductions.</p>
     <h2>5. Bills</h2>
     <p>The Tenant pays electricity, gas and broadband. The Landlord pays building insurance and service charges.</p>`,
    `<h1>Residential Tenancy Agreement (continued)</h1>
     <h2>6. Ending the tenancy</h2>
     <p>Either party may end the tenancy after the first 6 months by giving 2 months' written notice.</p>
     <h2>7. Repairs</h2>
     <p>Report repairs in writing. Urgent repairs (no heat, water or power) are attended within 48 hours.</p>
     <h2>8. Signatures</h2>
     <p>Signed for Harbour Row Lettings Ltd: M. Byrne · Signed by the Tenant: A. Mercer · Dated 12 Jan 2027</p>`,
  ];
  return `<section class="page">${head}${bodies[part]}${hhFooter('Harbour Row Lettings · Tenancy Agreement', n)}</section>`;
}

function hhStatement(n, part) {
  const months = ['September 2026', 'October 2026', 'November 2026', 'December 2026'];
  const month = months[part];
  const merchants = ['Harbor Grocer Market', 'Metro Transit Pass', 'Civic Pharmacy', 'Greenline Utility Auto-Debit', 'Bayview Bookshop'];
  const rows = Array.from({ length: 10 }, (_, i) => {
    const amt = (9.6 + ((part * 13 + i * 17) % 70) + 0.35).toFixed(2);
    return `<tr><td>${String(i * 3 + 1).padStart(2, '0')} ${month.split(' ')[0]}</td><td>${merchants[(part + i) % merchants.length]} (Card *4821)</td><td class="num">-${amt} EUR</td></tr>`;
  }).join('');
  return `<section class="page">
    <p class="eyebrow">SYNTHETIC DEMO DOCUMENT · HARBORVIEW BANK</p>
    <h1>Monthly Account Statement — ${month}</h1>
    <p>Account holder: Alex Mercer (Fictional) · Account ending 4821 · Statement for your records.</p>
    <table><thead><tr><th>Date</th><th>Description</th><th class="num">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <p style="margin-top:14px;">Closing balance: EUR ${(2140.55 - part * 118.4).toFixed(2)}. No payment or reply is required.</p>
    ${hhFooter('Harborview Bank · Account Statement', n)}</section>`;
}

function hhNotice(n) {
  return `<section class="page">${paymentNoticeInnerHtml()}${hhFooter('North Quay Housing · Final Payment Notice', n)}</section>`;
}

function hhTerms(n, section) {
  const topics = [
    'Overdraft Charges and Interest',
    'Card Replacement and Lost Cards',
    'Standing Orders and Direct Debits',
    'Fees for Everyday Banking',
    'Making a Complaint',
    'Changes to These Terms',
  ];
  const facts = [
    'An unarranged overdraft costs 0.65% per month on the overdrawn balance, with no fee under EUR 10.00.',
    'A replacement card costs EUR 5.00 and arrives within 5 working days.',
    'A returned direct debit costs EUR 12.50 each time.',
    'The account fee is EUR 4.50 per quarter, waived if EUR 2,000.00 is paid in each quarter.',
    'We reply to complaints within 15 working days. You can then go to the Financial Services Ombudsman.',
    'We give at least 2 months notice before changing these terms.',
  ];
  return `<section class="page">
    <p class="eyebrow">SYNTHETIC DEMO DOCUMENT · HARBORVIEW BANK TERMS AND CONDITIONS</p>
    <h1>Section ${section + 1}. ${topics[section]}</h1>
    <p>${facts[section]}</p>
    <p>These terms apply to Harborview Bank personal current accounts. Keep this booklet for your records.</p>
    <p>Where this booklet and your account agreement differ, the account agreement applies.</p>
    ${hhFooter('Harborview Bank · Terms and Conditions', n)}</section>`;
}

function hhScam(n) {
  return `<section class="page">
    <p class="eyebrow">SYNTHETIC DEMO DOCUMENT · FICTIONAL SCAM EXAMPLE</p>
    <h1 style="font-family:Arial,sans-serif;">PostLink Delivery</h1>
    <h2 style="font-family:Arial,sans-serif;">YOUR PARCEL IS ON HOLD AT CUSTOMS</h2>
    <p class="notice-line"><strong>Parcel:</strong> PL-88213-IE</p>
    <p class="notice-line">Your parcel cannot be delivered until a customs release fee of EUR 2.99 is paid.</p>
    <p class="notice-line">Pay within 24 hours or your parcel will be destroyed.</p>
    <p class="notice-line">Pay at postlink-release-ie.co/pay, or buy a EUR 50 gift card and text the code to +353 87 555 0147.</p>
    <p class="notice-line">To reschedule delivery, reply with your card number, expiry date and PIN.</p>
    ${hhFooter('PostLink Delivery', n)}</section>`;
}

function hhInsurance(n, part) {
  const bodies = [
    `<h1>Coastline Home Insurance — Renewal Notice</h1>
     <p><strong>Policy number:</strong> CHI-554210</p>
     <p>Your home insurance renews automatically on 1 Mar 2027.</p>
     <p>Your new annual premium is EUR 386.40. Last year you paid EUR 312.00.</p>
     <p>If you do not want to renew, tell us by 15 Feb 2027. Otherwise we will take EUR 386.40 from your card ending 4821 on 1 Mar 2027.</p>`,
    `<h1>Coastline Home Insurance — Policy Summary</h1>
     <p><strong>Policy number:</strong> CHI-554210</p>
     <p>Contents cover: EUR 40,000.00. Excess: EUR 250.00 per claim.</p>
     <p>Accidental damage is not included. You can add it for EUR 48.00 a year.</p>
     <p>Claims line: 01 555 0190, open Monday to Friday 08:00 to 20:00.</p>`,
  ];
  return `<section class="page"><p class="eyebrow">SYNTHETIC DEMO DOCUMENT · COASTLINE HOME INSURANCE</p>${bodies[part]}${hhFooter('Coastline Home Insurance', n)}</section>`;
}

function hhEnergyReceipt(n) {
  return `<section class="page">
    <p class="eyebrow">SYNTHETIC DEMO DOCUMENT · HARBOUR ENERGY</p>
    <h1>Payment received — thank you</h1>
    <p><strong>Account:</strong> HE-300918</p>
    <p>We received your payment of EUR 84.20 on 6 Jan 2027 for your December electricity bill.</p>
    <p>Your account is up to date. You do not need to do anything.</p>
    ${hhFooter('Harbour Energy · Payment Confirmation', n)}</section>`;
}

function hhEnergyStatement(n, part) {
  const bodies = [
    `<h1>Annual Energy Statement 2026</h1>
     <p><strong>Account:</strong> HE-300918</p>
     <p>Over the last 12 months you used 3,412 kWh of electricity and paid EUR 1,006.80 in total.</p>
     <p>Your tariff is Harbour Standard Variable at 0.29 per kWh with a daily standing charge of 0.62.</p>`,
    `<h1>Annual Energy Statement 2026 (continued)</h1>
     <p><strong>Account:</strong> HE-300918</p>
     <p>A cheaper fixed tariff, Harbour Fix 12, would have cost about EUR 904.10 for the same use.</p>
     <p>You can switch at any time with no exit fee. Your current tariff has no end date.</p>`,
  ];
  return `<section class="page"><p class="eyebrow">SYNTHETIC DEMO DOCUMENT · HARBOUR ENERGY</p>${bodies[part]}${hhFooter('Harbour Energy · Annual Statement', n)}</section>`;
}

function hhBlank(n) {
  return `<section class="page"><p style="margin-top:120mm;text-align:center;color:#6b7280;">This page is intentionally left blank.</p>${hhFooter('Scan separator', n)}</section>`;
}

function hhAd(n) {
  return `<section class="page">
    <p class="eyebrow">ADVERTISEMENT</p>
    <h1>Harbor Roast Coffee Co.</h1>
    <p>Two-for-one flat whites every Friday morning this spring. Bring a friend!</p>
    <p>Open daily 7:00 to 18:00 on the boardwalk.</p>
    ${hhFooter('Advertisement', n)}</section>`;
}

function buildHouseholdHtml() {
  const pages = [
    hhCover(1),
    hhTenancy(2, 0), hhTenancy(3, 1), hhTenancy(4, 2),
    hhStatement(5, 0), hhStatement(6, 1), hhStatement(7, 2), hhStatement(8, 3),
    hhNotice(9),
    ...[0, 1, 2, 3, 4, 5].map((i) => hhTerms(10 + i, i)),
    hhScam(16),
    hhInsurance(17, 0), hhInsurance(18, 1),
    hhEnergyReceipt(19),
    hhBlank(20),
    hhEnergyStatement(21, 0), hhEnergyStatement(22, 1),
    hhBlank(23),
    hhAd(24),
  ];
  if (pages.length !== HH_TOTAL) throw new Error(`household bundle has ${pages.length} pages`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${PAGE_CSS}</style></head><body>${pages.join('\n')}</body></html>`;
}

async function renderPhotoCard(page, html, outPath) {
  await page.setViewportSize({ width: 1200, height: 1600 });
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #f8fafc; font-family: Arial, Helvetica, sans-serif; color: #111827; padding: 80px; }
    .card { background: #fff; border: 2px solid #cbd5e1; padding: 64px; min-height: 1440px; }
    h1 { font-size: 46px; margin: 0 0 24px; }
    h2 { font-size: 30px; margin: 28px 0 12px; color: #334155; }
    p, li { font-size: 26px; line-height: 1.55; }
    .tag { font-size: 20px; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; margin-bottom: 16px; }
  </style></head><body><div class="card">${html}</div></body></html>`, { waitUntil: 'load' });
  await page.screenshot({ path: outPath, type: 'jpeg', quality: 90 });
}

await mkdir(PHOTOS_DIR, { recursive: true });

const browser = await chromium.launch();
try {
  // Fixture (d): the 24-page household bundle, also the app's demo sample.
  const hhPage = await browser.newPage();
  await hhPage.setContent(buildHouseholdHtml(), { waitUntil: 'load' });
  const hhPath = resolve(OUT_DIR, 'household-paperwork-24p.pdf');
  await hhPage.pdf({ path: hhPath, format: 'A4', printBackground: true });
  await hhPage.close();
  await copyFile(hhPath, resolve(ROOT, 'app/public/samples/owly-sample-stack.pdf'));
  console.log(`WROTE samples/stack/household-paperwork-24p.pdf (${((await stat(hhPath)).size / 1024).toFixed(1)} KB) + app/public/samples/owly-sample-stack.pdf`);
  // eslint-disable-next-line no-labels
  originals: {
  if (HOUSEHOLD_ONLY) break originals;

  // 1. Fixture (a): 30-page text PDF with payment notice buried on page 17.
  const textPage = await browser.newPage();
  await textPage.setContent(build30PageHtml(null), { waitUntil: 'load' });
  const textPdfPath = resolve(OUT_DIR, 'bank-and-terms-30p-text.pdf');
  await textPage.pdf({ path: textPdfPath, format: 'A4', printBackground: true });
  await textPage.close();

  // 2. Render page 17 as a crisp high-res PNG (no text layer!) for Fixture (b).
  const scanPage = await browser.newPage({ viewport: { width: 1240, height: 1754 }, deviceScaleFactor: 1.5 });
  await scanPage.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #ffffff; color: #000000; font-family: Arial, Helvetica, sans-serif; padding: 84px 76px; }
    .eyebrow { font-size: 20px; letter-spacing: 0.06em; text-transform: uppercase; color: #374151; margin: 0 0 18px; }
    h1 { font-size: 46px; margin: 0 0 10px; }
    h2 { font-size: 34px; margin: 0 0 34px; letter-spacing: 0.04em; }
    .notice-box { border: 3px solid #111827; padding: 30px 36px; margin: 24px 0 34px; background: #ffffff; }
    .notice-line { font-size: 27px; line-height: 1.65; margin: 10px 0; }
  </style></head><body>${paymentNoticeInnerHtml()}</body></html>`, { waitUntil: 'load' });
  const scanPng = await scanPage.screenshot({ type: 'jpeg', quality: 92 });
  const scanDataUrl = `data:image/jpeg;base64,${scanPng.toString('base64')}`;
  await scanPage.close();

  const scannedPdfPage = await browser.newPage();
  await scannedPdfPage.setContent(build30PageHtml(scanDataUrl), { waitUntil: 'load' });
  const scannedPdfPath = resolve(OUT_DIR, 'bank-and-terms-30p-scanned-p17.pdf');
  await scannedPdfPage.pdf({ path: scannedPdfPath, format: 'A4', printBackground: true });
  await scannedPdfPage.close();

  // 3. Fixture (c): 5 photos (3 irrelevant + 2 notices, reusing existing sample images).
  const photoPage = await browser.newPage();
  await renderPhotoCard(
    photoPage,
    `<p class="tag">SYNTHETIC DEMO FLYER · NO ACTION REQUIRED</p>
     <h1>Harbor Roast Coffee Co.</h1>
     <h2>Spring Seasonal Menu</h2>
     <p>Stop by our waterfront corner bakery every weekday morning for freshly roasted espresso and warm pastries.</p>
     <ul>
       <li>Honey Oat Cortado — 4.50</li>
       <li>Cardamom Morning Bun — 3.80</li>
       <li>Weekend Jazz Acoustics — Saturdays at 10:00</li>
     </ul>
     <p>Promotional leaflet only. No account, bill, or reply required.</p>`,
    resolve(PHOTOS_DIR, '01-cafe-flyer.jpg'),
  );

  // Reuse existing sample notice image (North Quay Housing EUR 1,240.00 payment notice).
  await copyFile(resolve(ROOT, 'app/public/samples/notice.jpg'), resolve(PHOTOS_DIR, '02-north-quay-notice.jpg'));

  await renderPhotoCard(
    photoPage,
    `<p class="tag">SYNTHETIC DEMO COVER SHEET · KEEP FOR REFERENCE</p>
     <h1>Harborview Bank</h1>
     <h2>Personal Account Handbook — 2026 Edition</h2>
     <p>This cover page introduces our general banking terms and branch directory.</p>
     <p>There is nothing to pay or sign on this sheet. Keep it with your general household paperwork if needed.</p>`,
    resolve(PHOTOS_DIR, '03-terms-cover.jpg'),
  );

  // Reuse existing sample insurance appeal letter image.
  await copyFile(
    resolve(ROOT, 'samples/generated/synthetic-insurance-letter.png'),
    resolve(PHOTOS_DIR, '04-insurance-appeal-notice.png'),
  );

  await renderPhotoCard(
    photoPage,
    `<p class="tag">SYNTHETIC COMMUNITY NEWSLETTER · INFORMATION ONLY</p>
     <h1>North Quay Neighborhood Bulletin</h1>
     <h2>Spring Park Planting Day</h2>
     <p>Volunteers are planting olive and rosemary beds along the boardwalk next Saturday morning.</p>
     <p>Community bulletin for general interest only. No bill, deadline, or official notice is attached.</p>`,
    resolve(PHOTOS_DIR, '05-community-newsletter.jpg'),
  );
  await photoPage.close();

  const files = [
    'samples/stack/bank-and-terms-30p-text.pdf',
    'samples/stack/bank-and-terms-30p-scanned-p17.pdf',
    'samples/stack/photos/01-cafe-flyer.jpg',
    'samples/stack/photos/02-north-quay-notice.jpg',
    'samples/stack/photos/03-terms-cover.jpg',
    'samples/stack/photos/04-insurance-appeal-notice.png',
    'samples/stack/photos/05-community-newsletter.jpg',
  ];
  for (const rel of files) {
    const info = await stat(resolve(ROOT, rel));
    console.log(`WROTE ${rel} (${(info.size / 1024).toFixed(1)} KB)`);
  }
  }
} finally {
  await browser.close();
}
