#!/usr/bin/env node
/**
 * Browser acceptance harness for the Agent 3 evidence viewer / judge path.
 *
 * Everything here runs against DEV-ONLY synthetic mocks (?judgeMock=... and
 * window.plainpaperJudgeMock). It does NOT exercise a live upstream, a real
 * phone, or a screen reader. Results are written with an explicit
 * "mock — emulated Chromium" label.
 *
 * Usage:
 *   npm --prefix src/web run dev   # then, in another shell:
 *   node scripts/judge-acceptance.mjs [baseUrl]
 *
 * Default baseUrl: http://localhost:5188/
 */
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(new URL('../src/web/package.json', import.meta.url));
const { chromium } = require('playwright');
const axePath = require.resolve('axe-core/axe.min.js');

const base = process.argv[2] ?? 'http://localhost:5188/';
const OUT = process.env.JUDGE_ACCEPTANCE_OUT ?? 'evaluation/judge-demo';
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const results = [];
const consoleErrors = [];

function git(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function step(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, pass: true, detail: detail ?? null });
    console.log(`PASS  ${name}`);
  } catch (e) {
    const message = e instanceof Error ? e.message.split('\n')[0] : String(e);
    results.push({ name, pass: false, detail: message });
    console.log(`FAIL  ${name} — ${message}`);
  }
}

async function newPage(browser, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(() => {
    window.__createdObjectUrls = [];
    window.__revokedObjectUrls = [];
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      window.__createdObjectUrls.push(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      window.__revokedObjectUrls.push(url);
      return revoke(url);
    };
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  return { context, page };
}

async function activeInfo(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    return {
      tag: el.tagName.toLowerCase(),
      text: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim(),
      pressed: el.getAttribute('aria-pressed'),
      isSourceBtn: el.classList.contains('source-btn'),
    };
  });
}

async function tabUntil(page, match, { max = 220, shift = false, label = '' } = {}) {
  const seen = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(shift ? 'Shift+Tab' : 'Tab');
    const info = await activeInfo(page);
    seen.push(info);
    if (info && match(info)) return { info, steps: i + 1 };
  }
  throw new Error(
    `Tab target not found: ${label}. Trail: ${JSON.stringify(seen.slice(-8).map((s) => `${s?.tag}:${s?.text?.slice(0, 40)}`))}`,
  );
}

async function liveRegionText(page) {
  return page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('[role="status"][aria-live="polite"]'));
    return nodes.map((n) => (n.textContent ?? '').trim()).filter(Boolean).join(' | ');
  });
}

async function overflow(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    overflowing: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));
}

async function boxGeometry(page) {
  return page.evaluate(() => {
    const frame = document.querySelector('.photo-frame')?.getBoundingClientRect();
    const box = document.querySelector('.photo-box[data-box="active"]')?.getBoundingClientRect();
    if (!frame || !box) return null;
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    return {
      frame: { x: frame.x, y: frame.y, width: frame.width, height: frame.height },
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      centerInside: cx >= frame.left && cx <= frame.right && cy >= frame.top && cy <= frame.bottom,
      centerInViewport: cx >= 0 && cx <= window.innerWidth && cy >= 0 && cy <= window.innerHeight,
    };
  });
}

async function waitForBoxVisible(page, timeout = 1800) {
  const started = Date.now();
  let geom = null;
  while (Date.now() - started < timeout) {
    geom = await boxGeometry(page);
    if (geom?.centerInside && geom?.centerInViewport) return geom;
    await page.waitForTimeout(80);
  }
  return geom;
}

async function axeRun(page) {
  // Let entrance animations finish so axe measures final colors.
  await page.waitForTimeout(350);
  await page.addScriptTag({ path: axePath });
  const summary = await page.evaluate(
    async ({ tags }) => {
      const r = await window.axe.run(document, { runOnly: { type: 'tag', values: tags } });
      return {
        violations: r.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          targets: v.nodes.slice(0, 4).map((n) => n.target.join(' ')),
        })),
      };
    },
    { tags: AXE_TAGS },
  );
  return summary.violations;
}

async function openMock(page, scenario, extra = '') {
  await page.goto(`${base}?judgeMock=${scenario}${extra}`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-final-card], [data-failure]').first().waitFor({ timeout: 10000 });
  // Let the view-change focus/scroll-to-top settle before interacting.
  await page.waitForTimeout(300);
}

async function activateDeadlineByKeyboard(page) {
  const found = await tabUntil(
    page,
    (el) => el.isSourceBtn && /supports the deadline/.test(el.text),
    { label: 'deadline Found in letter control' },
  );
  await page.keyboard.press('Enter');
  await page.waitForTimeout(120);
  return found;
}

const main = async () => {
  const browser = await chromium.launch();
  const meta = {
    schema: 'plainpaper.judge-acceptance/v1',
    generatedAt: new Date().toISOString(),
    mode: 'mock — emulated Chromium, mocked upstream calls, synthetic documents',
    physicalDevice: false,
    screenReader: false,
    baseUrl: base,
    branch: git('git rev-parse --abbrev-ref HEAD'),
    commit: git('git rev-parse --short HEAD'),
    axeTags: AXE_TAGS,
    viewports: { desktop: '1280x900', phone: '390x844' },
  };

  // 1. Desktop denial: labels, timing, origin distinction, keyboard/focus, photo box, text viewer.
  {
    const { context, page } = await newPage(browser);
    await openMock(page, 'denial');

    await step('denial: card, Found in letter label, no trust badge or model confidence', async () => {
      const text = await page.locator('body').innerText();
      expect(text.includes('Found in letter'), 'missing Found in letter');
      expect(!text.includes('Verified ·'), 'legacy Verified trust badge still shown');
      expect(!text.includes('Not confirmed in letter'), 'legacy Not confirmed label still shown');
      expect(!text.includes('likely, but not certain'), 'model confidence copy still shown');
      expect(!text.includes('a guess from unclear text'), 'model confidence copy still shown');
      expect(text.includes('Fictional reference directory'), 'fictional reference provenance missing');
      expect(text.includes('Live AI reading'), 'live origin label missing');
      expect(text.includes('upstream'), 'origin badge does not label upstream latency');
      expect(text.includes('Match:'), 'contact match status missing');
      expect(text.includes('does not authenticate the letter'), 'match copy must say it does not authenticate the letter');
      return { origin: await page.locator('.toolbar-origin').innerText() };
    });

    await step('denial: end-to-end elapsed is separate and single when facts+contact render together', async () => {
      const elapsed = page.locator('[data-elapsed]');
      await elapsed.waitFor({ timeout: 3000 });
      const kind = await elapsed.getAttribute('data-elapsed');
      const text = await elapsed.innerText();
      const originText = await page.locator('.toolbar-origin').innerText();
      expect(kind === 'single', `expected one elapsed time, got ${kind}`);
      expect(/Result in (<0\.1|\d+\.\d) s from photo acceptance/.test(text), `unexpected elapsed text: ${text}`);
      expect(!text.includes('upstream'), 'end-to-end elapsed must not show upstream latency');
      expect(originText.includes('upstream'), 'origin badge should show upstream latency');
      return { elapsed: text, origin: originText };
    });

    await step('denial: appeal workflow is out of the photo judge path', async () => {
      expect((await page.getByRole('button', { name: /Start guided draft/ }).count()) === 0, 'workflow panel rendered in judge path');
    });

    await step('denial: keyboard activation keeps focus, announces excerpt, draws box and pans/zooms', async () => {
      const found = await activateDeadlineByKeyboard(page);
      const info = await activeInfo(page);
      expect(info?.isSourceBtn && info.pressed === 'true', `focus left the activating control: ${JSON.stringify(info)}`);
      const boxes = await page.locator('.photo-box[data-box="active"]').count();
      expect(boxes >= 1, 'no active photo box');
      const label = await page.locator('.photo-frame-label').first().innerText();
      expect(label.includes('Found in letter'), 'box label missing non-color text');
      const style = await page.locator('.photo-box[data-box="active"]').first().evaluate((el) => {
        const s = getComputedStyle(el);
        return { borderWidth: s.borderTopWidth, outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth };
      });
      expect(parseFloat(style.borderWidth) >= 2, `active box border too thin: ${style.borderWidth}`);
      expect(style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0, 'active box lacks non-color outline cue');
      const geom = await waitForBoxVisible(page);
      expect(geom?.centerInside && geom?.centerInViewport, `active box not visible: ${JSON.stringify(geom)}`);
      const transform = await page.locator('.photo-stage').evaluate((el) => getComputedStyle(el).transform);
      expect(transform !== 'none', 'photo did not pan/zoom');
      const live = await liveRegionText(page);
      expect(live.includes('Any appeal must be received in writing by January 14, 2027.'), `live region missing excerpt: ${live}`);
      return { steps: found.steps, boxes, transform, live };
    });

    await step('denial: text viewer still highlights the verified span', async () => {
      await page.getByRole('button', { name: 'Text', exact: true }).click();
      await page.locator('.paper mark[data-active="true"]').first().waitFor({ timeout: 2000 });
      const mark = await page.locator('.paper mark[data-active="true"]').first().innerText();
      expect(mark.includes('Any appeal must be received in writing by January 14, 2027.'), `text mark missing excerpt: ${mark}`);
      const focusable = await page.locator('.viewer-canvas').getAttribute('tabindex');
      expect(focusable === '0', 'text viewer not keyboard focusable');
      const decoration = await page.locator('.paper mark[data-active="true"]').first().evaluate((el) => getComputedStyle(el).textDecorationLine);
      expect(decoration.includes('underline'), `active mark lacks non-color underline: ${decoration}`);
      await page.getByRole('button', { name: 'Photo', exact: true }).click();
    });

    await step('denial: contact number maps to its printed line', async () => {
      const found = await tabUntil(page, (el) => el.isSourceBtn && /supports the printed phone number/.test(el.text), {
        label: 'printed phone number control',
      });
      await page.keyboard.press('Enter');
      await page.waitForTimeout(120);
      const info = await activeInfo(page);
      expect(info?.isSourceBtn && info.pressed === 'true', 'focus left contact control');
      const boxes = await page.locator('.photo-box[data-box="active"]').count();
      expect(boxes >= 1, 'no photo box for printed contact');
      const geom = await waitForBoxVisible(page);
      expect(geom?.centerInside && geom?.centerInViewport, `contact box not visible: ${JSON.stringify(geom)}`);
      const live = await liveRegionText(page);
      expect(live.includes('(800) 555-0142'), `live region missing phone excerpt: ${live}`);
      return { steps: found.steps };
    });

    await step('denial: axe has zero violations on the photo result', async () => {
      const violations = await axeRun(page);
      expect(violations.length === 0, `axe violations: ${JSON.stringify(violations)}`);
    });

    await step('denial: high contrast keeps non-color cues and zero axe violations', async () => {
      await page.getByRole('button', { name: 'Display' }).click();
      await page.getByRole('switch', { name: /High contrast/ }).click();
      await page.keyboard.press('Escape');
      expect((await page.evaluate(() => document.documentElement.dataset.contrast)) === 'high', 'high contrast not applied');
      await page.waitForTimeout(200);
      const style = await page.locator('.photo-box[data-box="active"]').first().evaluate((el) => {
        const s = getComputedStyle(el);
        return { borderWidth: s.borderTopWidth, outlineStyle: s.outlineStyle };
      });
      expect(parseFloat(style.borderWidth) >= 2 && style.outlineStyle !== 'none', 'high-contrast box lost non-color cue');
      const violations = await axeRun(page);
      expect(violations.length === 0, `axe violations (high contrast): ${JSON.stringify(violations)}`);
      await page.getByRole('button', { name: 'Display' }).click();
      await page.getByRole('switch', { name: /High contrast/ }).click();
      await page.keyboard.press('Escape');
    });

    await step('denial: large text scales, keeps box visible, and has no horizontal overflow', async () => {
      await page.getByRole('button', { name: 'Display' }).click();
      await page.getByRole('switch', { name: /Larger text/ }).click();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      const size = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
      expect(size === '19px', `expected 19px root, got ${size}`);
      const ov = await overflow(page);
      expect(!ov.overflowing, `horizontal overflow at large text: ${JSON.stringify(ov)}`);
      const geom = await waitForBoxVisible(page);
      expect(geom?.centerInside && geom?.centerInViewport, `active box not visible at large text: ${JSON.stringify(geom)}`);
      const violations = await axeRun(page);
      expect(violations.length === 0, `axe violations (large text): ${JSON.stringify(violations)}`);
      await page.getByRole('button', { name: 'Display' }).click();
      await page.getByRole('switch', { name: /Larger text/ }).click();
      await page.keyboard.press('Escape');
    });

    await step('denial: reduced motion makes pan/zoom and mark animation instant', async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      // Toggle deadline off and on so the transform changes under reduced motion.
      await page.getByRole('button', { name: /Showing in letter/ }).first().click();
      await page.waitForTimeout(50);
      await page.getByRole('button', { name: /Found in letter/ }).first().click();
      await page.waitForTimeout(120);
      const transition = await page.locator('.photo-stage').evaluate((el) => getComputedStyle(el).transitionDuration);
      expect(parseFloat(transition) <= 0.001, `photo stage transition not effectively instant: ${transition}`);
      const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
      expect(running === 0, `animations still running under reduced motion: ${running}`);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    });

    await step('denial: restart clears result, photo URL, highlight, and timer', async () => {
      const createdBefore = await page.evaluate(() => window.__createdObjectUrls.slice());
      await page.getByRole('button', { name: 'New letter' }).click();
      await page.locator('#letter-text').waitFor({ timeout: 3000 });
      expect((await page.locator('[data-final-card]').count()) === 0, 'result card persisted after restart');
      expect((await page.locator('.photo-box').count()) === 0, 'photo box persisted after restart');
      expect((await page.locator('[data-elapsed]').count()) === 0, 'timer persisted after restart');
      const revoked = await page.evaluate(() => window.__revokedObjectUrls.slice());
      expect(createdBefore.some((u) => revoked.includes(u)), 'photo object URL was not revoked on restart');
      return { revoked: revoked.length };
    });

    await context.close();
  }

  // 2. Stale state: cropped after denial, then new denial, and late response after leaving.
  {
    const { context, page } = await newPage(browser);
    await openMock(page, 'denial');
    await activateDeadlineByKeyboard(page);
    await page.getByRole('button', { name: 'New letter' }).click();
    await page.locator('#letter-text').waitFor({ timeout: 3000 });

    await step('stale: cropped denial after restart shows no deadline, no stale highlight, asks for full page', async () => {
      await page.evaluate(() => window.plainpaperJudgeMock?.('cropped'));
      await page.locator('[data-failure]').waitFor({ timeout: 5000 });
      const text = await page.locator('body').innerText();
      expect(!text.includes('January 14, 2027'), 'stale deadline text appeared in cropped result');
      expect((await page.locator('.keyfact-value').count()) === 0, 'cropped refusal shows a deadline keyfact');
      expect((await page.locator('mark[data-active="true"]').count()) === 0, 'stale highlight persisted');
      expect((await page.locator('.photo-box').count()) === 0, 'stale photo box persisted');
      expect(text.includes('Take a photo of the full page'), 'full-page retake instruction missing');
      expect(text.includes('bottom edge'), 'concrete bottom-edge instruction missing');
      expect(text.includes('Show the text I could read'), 'refusal source toggle missing');
      expect((await page.locator('[data-live-failure-offer]').count()) === 0, 'cropped refusal wrongly offers live-failure sample playback');
    });

    await step('stale: refusal source toggle still works', async () => {
      await page.getByRole('button', { name: /Show the text I could read/ }).click();
      await page.locator('.viewer-canvas .paper').waitFor({ timeout: 2000 });
      expect((await page.locator('.viewer-canvas .paper').innerText()).includes('YOU HAVE THE RIGHT TO APPEAL'), 'refusal source text missing');
    });

    await step('stale: a new photo result starts with no prior highlight or box', async () => {
      await page.evaluate(() => window.plainpaperJudgeMock?.('denial'));
      await page.locator('[data-final-card]').waitFor({ timeout: 5000 });
      expect((await page.locator('.source-btn[aria-pressed="true"]').count()) === 0, 'prior highlight persisted into new result');
      expect((await page.locator('.photo-box[data-box="active"]').count()) === 0, 'prior active box persisted');
      await page.locator('[data-elapsed]').waitFor({ timeout: 3000 });
    });

    await step('stale: late response after leaving processing does not repopulate', async () => {
      await page.goto(`${base}?judgeMock=denial&mockDelay=900`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Reading your letter' }).waitFor({ timeout: 3000 });
      await page.locator('.brand').click();
      await page.locator('#letter-text').waitFor({ timeout: 3000 });
      await page.waitForTimeout(1300);
      expect((await page.locator('#letter-text').count()) === 1, 'left intake unexpectedly');
      expect((await page.locator('[data-final-card]').count()) === 0, 'late response rendered a card');
      expect((await page.locator('[data-elapsed]').count()) === 0, 'late response rendered a timer');
      expect((await page.locator('.photo-box').count()) === 0, 'late response rendered a photo box');
      const state = await page.evaluate(() => ({
        created: window.__createdObjectUrls.slice(),
        revoked: window.__revokedObjectUrls.slice(),
      }));
      expect(state.created.length > 0, 'late mock did not create a photo URL');
      expect(state.created.every((u) => state.revoked.includes(u)), 'late photo URL was not revoked');
    });

    await context.close();
  }

  // 3. Payment demand mismatch path.
  {
    const { context, page } = await newPage(browser);
    await openMock(page, 'payment');

    await step('payment: mismatch shows both numbers side by side with safe copy', async () => {
      const status = await page.locator('[data-contact-status]').getAttribute('data-contact-status');
      expect(status === 'mismatch', `expected mismatch, got ${status}`);
      const text = await page.locator('.contact-check').innerText();
      expect(text.includes('(800) 555-0199'), 'printed number missing');
      expect(text.includes('(800) 555-0142'), 'reference number missing');
      expect(text.includes('Fictional reference directory'), 'reference provenance missing');
      expect(text.includes('Don’t use the printed number yet'), 'mismatch safe copy missing');
      expect(text.includes('independent channel'), 'independent-channel instruction missing');
      expect(!/scam confirmed/i.test(text), 'must not say scam confirmed');
      expect(!/safe to pay/i.test(text), 'must not say safe to pay');
      return { status };
    });

    await step('payment: tapping the printed number highlights its line on the photo', async () => {
      const found = await tabUntil(page, (el) => el.isSourceBtn && /supports the printed phone number/.test(el.text), {
        label: 'payment phone control',
      });
      await page.keyboard.press('Enter');
      await page.waitForTimeout(120);
      const info = await activeInfo(page);
      expect(info?.isSourceBtn && info.pressed === 'true', 'focus left activating control');
      expect((await page.locator('.photo-box[data-box="active"]').count()) >= 1, 'no box on payment phone line');
      const live = await liveRegionText(page);
      expect(live.includes('(800) 555-0199'), `announcement missing printed phone: ${live}`);
      return { steps: found.steps };
    });

    await step('payment: axe has zero violations', async () => {
      const violations = await axeRun(page);
      expect(violations.length === 0, `axe violations: ${JSON.stringify(violations)}`);
    });

    await context.close();
  }

  // 4. Geometry fallbacks and withheld spans.
  for (const scenario of ['invalid-geometry', 'ambiguous-geometry', 'missing-geometry']) {
    const { context, page } = await newPage(browser);
    await openMock(page, scenario);
    await step(`${scenario}: no box, verified text fallback, focus retained`, async () => {
      const found = await activateDeadlineByKeyboard(page);
      expect((await page.locator('.photo-box[data-box="active"]').count()) === 0, 'box drawn for unusable geometry');
      await page.locator('.viewer-fallback').waitFor({ timeout: 2000 });
      const fallback = await page.locator('.viewer-fallback').innerText();
      expect(fallback.includes('Any appeal must be received in writing by January 14, 2027.'), 'verified source excerpt missing from fallback');
      const info = await activeInfo(page);
      expect(info?.isSourceBtn && info.pressed === 'true', 'focus left activating control');
      const live = await liveRegionText(page);
      expect(live.includes('letter text'), `announcement did not explain text fallback: ${live}`);
      await page.getByRole('button', { name: /Show the letter text/ }).click();
      await page.locator('.paper mark[data-active="true"]').first().waitFor({ timeout: 2000 });
      return { steps: found.steps };
    });
    await context.close();
  }

  {
    const { context, page } = await newPage(browser);
    await openMock(page, 'ambiguous-span');
    await step('ambiguous-span: withheld span shows Couldn\'t confirm and draws no box', async () => {
      const keyfact = page.locator('.keyfact').first();
      const text = await keyfact.innerText();
      expect(text.includes("Couldn't confirm"), `expected Couldn't confirm, got: ${text}`);
      expect((await page.locator('.keyfact').first().locator('.source-btn').count()) === 0, 'withheld span is still clickable');
      expect((await page.locator('.photo-box[data-box="active"]').count()) === 0, 'box drawn for withheld span');
      const bodyText = await page.locator('body').innerText();
      expect(bodyText.includes('Found in letter'), 'other facts should still show Found in letter');
      expect(bodyText.includes("Couldn't confirm some facts"), 'toolbar must not claim all facts found when one is withheld');
      const disclosure = await page.locator('.card-checks').innerText();
      expect(!/Deadline — Found in letter/.test(disclosure), 'disclosure must not contradict the withheld deadline');
    });
    await context.close();
  }

  {
    const { context, page } = await newPage(browser);
    await openMock(page, 'not-checked');
    await step('contact not checked: safe copy, no green light, reference provenance present', async () => {
      const status = await page.locator('[data-contact-status]').getAttribute('data-contact-status');
      expect(status === 'not_checked', `expected not_checked, got ${status}`);
      const text = await page.locator('.contact-check').innerText();
      expect(text.includes('not a green light'), 'not-checked safe copy missing');
      expect(text.includes('No reference entry'), 'missing reference placeholder absent');
      expect(text.includes('Fictional reference directory'), 'reference provenance missing');
      expect(!/scam confirmed/i.test(text) && !/safe to pay/i.test(text), 'unsafe claim in not-checked copy');
    });
    await context.close();
  }

  // 5. Live failure: explicit sample offer, never automatic.
  {
    const { context, page } = await newPage(browser);
    await openMock(page, 'live-failure');
    await step('live failure: explicitly offers sample playback and never switches automatically', async () => {
      await page.locator('[data-live-failure-offer]').waitFor({ timeout: 2000 });
      const offer = await page.locator('[data-live-failure-offer]').innerText();
      expect(offer.includes('Sample playback'), 'sample playback label missing from offer');
      await page.waitForTimeout(600);
      expect((await page.locator('[data-failure]').count()) === 1, 'auto-switched away from failure');
      expect((await page.locator('[data-final-card]').count()) === 0, 'auto-switched to a sample card');
    });
    await step('live failure: choosing the sample labels it Sample playback and keeps workflow flow', async () => {
      await page.getByRole('button', { name: /Play a sample letter/ }).click();
      await page.locator('[data-final-card]').waitFor({ timeout: 15000 });
      const origin = await page.locator('.toolbar-origin').innerText();
      expect(origin.includes('Sample playback · no AI call'), `sample origin label missing: ${origin}`);
      expect((await page.locator('[data-elapsed]').count()) === 0, 'sample playback must not show a manufactured elapsed timer');
      expect((await page.getByRole('button', { name: /Start guided draft/ }).count()) === 1, 'existing appeal workflow flow broke');
    });
    await context.close();
  }

  // 6. Contact delay: two honest elapsed times.
  {
    const { context, page } = await newPage(browser);
    await openMock(page, 'denial', '&contactDelay=600');
    await step('timing: delayed contact shows first-fact and final-card times separately', async () => {
      await page.locator('[data-contact-status]').waitFor({ timeout: 5000 });
      await page.waitForTimeout(150);
      const elapsed = page.locator('[data-elapsed]');
      const kind = await elapsed.getAttribute('data-elapsed');
      const text = await elapsed.innerText();
      expect(kind === 'split', `expected split timing, got ${kind}`);
      expect(text.includes('First fact') && text.includes('Final card'), `unexpected split text: ${text}`);
      return { elapsed: text };
    });
    await context.close();
  }

  // 7. Viewports: desktop + phone across the three runbook paths.
  for (const [label, viewport] of [
    ['desktop', { width: 1280, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const { context, page } = await newPage(browser, viewport);
    await step(`${label}: denial path fits, activates, and draws a visible box`, async () => {
      await openMock(page, 'denial');
      const ov = await overflow(page);
      expect(!ov.overflowing, `overflow: ${JSON.stringify(ov)}`);
      await activateDeadlineByKeyboard(page);
      const geom = await waitForBoxVisible(page);
      expect(geom?.centerInside && geom?.centerInViewport, `box not visible in viewport: ${JSON.stringify(geom)}`);
      expect(geom.frame.width > 0 && geom.frame.height > 0, 'photo frame collapsed');
      return { viewport: `${viewport.width}x${viewport.height}`, frame: geom.frame };
    });
    await step(`${label}: payment mismatch path fits`, async () => {
      await openMock(page, 'payment');
      const ov = await overflow(page);
      expect(!ov.overflowing, `overflow: ${JSON.stringify(ov)}`);
      const status = await page.locator('[data-contact-status]').getAttribute('data-contact-status');
      expect(status === 'mismatch', 'mismatch status missing');
    });
    await step(`${label}: cropped path fits and shows no deadline`, async () => {
      await openMock(page, 'cropped');
      const ov = await overflow(page);
      expect(!ov.overflowing, `overflow: ${JSON.stringify(ov)}`);
      expect((await page.locator('.keyfact-value').count()) === 0, 'cropped path shows a deadline');
      expect((await page.locator('body').innerText()).includes('Take a photo of the full page'), 'full-page instruction missing');
    });
    await step(`${label}: axe has zero violations on denial`, async () => {
      await openMock(page, 'denial');
      const violations = await axeRun(page);
      expect(violations.length === 0, `axe violations: ${JSON.stringify(violations)}`);
    });
    await context.close();
  }

  await browser.close();

  const realErrors = consoleErrors.filter((e) => !/Failed to load resource/.test(e));
  results.push({ name: 'no console/page errors', pass: realErrors.length === 0, detail: realErrors[0] ?? null });
  if (realErrors.length) console.log(`FAIL  no console/page errors — ${realErrors[0]}`);
  else console.log('PASS  no console/page errors');

  const failed = results.filter((r) => !r.pass);
  const receipt = {
    ...meta,
    note: 'Emulated Chromium against dev-only mocks. Not a physical phone/desktop run and not a screen-reader pass.',
    summary: { total: results.length, passed: results.length - failed.length, failed: failed.length },
    checks: results,
  };
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(path.join(OUT, 'mock-acceptance.json'), JSON.stringify(receipt, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    for (const f of failed) console.log(`  FAIL ${f.name}: ${f.detail}`);
    process.exitCode = 1;
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
