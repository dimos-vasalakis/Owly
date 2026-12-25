/**
 * Vercel build (Build Output API v3): the website plus live reading functions.
 *
 *   node scripts/build-vercel.mjs
 *
 * 1. Builds the web app (app/dist) with browser photo reading on.
 * 2. Bundles scripts/vercel-api.ts into one self-contained ESM file with
 *    esbuild (installed with Vite), so no TypeScript runs on Vercel.
 * 3. Writes .vercel/output: static files, one function behind every API route, and the
 *    routing and headers the site used before (SPA fallback, asset caching,
 *    security headers).
 */
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../app/package.json', import.meta.url));
const esbuild = require('esbuild');

const OUT = '.vercel/output';
const ROUTES = ['health', 'extract', 'photo', 'case/read', 'stack/classify', 'stack/summarize', 'stack/ask'];

execSync('npm --prefix app run build', { stdio: 'inherit', env: { ...process.env, VITE_OWLY_BROWSER_OCR: '1' } });

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/static`, { recursive: true });
cpSync('app/dist', `${OUT}/static`, { recursive: true });
rmSync(`${OUT}/static/api`, { recursive: true, force: true });

const bundle = await esbuild.build({
  entryPoints: ['scripts/vercel-api.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  write: false,
  logLevel: 'warning',
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
const code = bundle.outputFiles[0].contents;

// The routes share one function (symlinks are deployed once), so they also share
// its in-memory limits.
const [first, ...others] = ROUTES.map((route) => `${OUT}/functions/api/${route}.func`);
{
  const dir = first;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/index.mjs`, code);
  writeFileSync(
    `${dir}/.vc-config.json`,
    JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60 }, null, 2),
  );
}
for (const dir of others) {
  mkdirSync(dirname(dir), { recursive: true });
  symlinkSync(relative(dirname(dir), first), dir);
}

const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};
writeFileSync(
  `${OUT}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '/assets/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable', ...security }, continue: true },
        { src: '/tesseract/(.*)', headers: { 'Cache-Control': 'public, max-age=604800', ...security }, continue: true },
        { src: '/pdfjs/(.*)', headers: { 'Cache-Control': 'public, max-age=604800', ...security }, continue: true },
        { src: '/(.*)', headers: security, continue: true },
        { handle: 'filesystem' },
        { src: '/api/(.*)', status: 404 },
        { src: '/(.*)', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);
console.log(`Vercel output ready: static site + one function (${(code.length / 1024).toFixed(0)} KB) behind ${ROUTES.length} live routes`);
