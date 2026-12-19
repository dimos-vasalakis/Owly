import { createReadStream, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Browser photo reading (hosted site): Tesseract engine and language data,
// served from our own origin under /tesseract/ so photos never leave the page.
const OCR_ASSETS: Record<string, string> = {
  'tesseract/worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract/core/tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract/core/tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract/lang/eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  'tesseract/lang/ell.traineddata.gz': '@tesseract.js-data/ell/4.0.0_best_int/ell.traineddata.gz',
  'tesseract/lang/spa.traineddata.gz': '@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz',
};
const PDFJS_ASSETS: Record<string, string> = {
  'pdfjs/pdf.worker.min.mjs': 'pdfjs-dist/build/pdf.worker.min.mjs',
  // Decoders for JPEG2000 / JBIG2 scans and colour profiles, plus the standard
  // fonts for PDFs that don't embed theirs. pdf.js fetches these on demand.
  ...Object.fromEntries(
    ['wasm', 'standard_fonts', 'iccs'].flatMap((dir) =>
      readdirSync(fileURLToPath(new URL(`./node_modules/pdfjs-dist/${dir}`, import.meta.url)))
        .filter((name) => !name.startsWith('LICENSE'))
        .map((name) => [`pdfjs/${dir}/${name}`, `pdfjs-dist/${dir}/${name}`]),
    ),
  ),
};
const PDFJS_TYPES: Record<string, string> = {
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
};
const ocrAsset = (key: string) => fileURLToPath(new URL(`./node_modules/${OCR_ASSETS[key]}`, import.meta.url));
const pdfjsAsset = (key: string) => fileURLToPath(new URL(`./node_modules/${PDFJS_ASSETS[key]}`, import.meta.url));

export default defineConfig(({ command, isPreview }) => {
  const browserOcr = process.env.VITE_OWLY_BROWSER_OCR === '1';
  const judgePhoto = command === 'serve' && !isPreview && process.env.VITE_PLAINPAPER_JUDGE_PHOTO === '1';
  const proxyPort = Number(process.env.PLAINPAPER_PROXY_PORT ?? 8787);
  const localProxy = { target: `http://127.0.0.1:${proxyPort}`, changeOrigin: false };
  return {
    plugins: [react(), tailwindcss(), {
      name: 'plainpaper-judge-loopback',
      configResolved(config) {
        if (judgePhoto && config.server.host !== '127.0.0.1') {
          throw new Error('Judge photo intake requires a dev server bound to 127.0.0.1.');
        }
      },
    }, {
      name: 'owly-browser-ocr-assets',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const key = (req.url ?? '').split('?')[0].slice(1);
          if (key in PDFJS_ASSETS) {
            const ext = key.slice(key.lastIndexOf('.'));
            res.setHeader('content-type', PDFJS_TYPES[ext] ?? 'application/octet-stream');
            createReadStream(pdfjsAsset(key)).pipe(res);
            return;
          }
          if (key in OCR_ASSETS) {
            res.setHeader('content-type', key.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
            createReadStream(ocrAsset(key)).pipe(res);
            return;
          }
          return next();
        });
      },
      generateBundle() {
        for (const fileName of Object.keys(PDFJS_ASSETS)) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync(pdfjsAsset(fileName)) });
        }
        for (const fileName of Object.keys(OCR_ASSETS)) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync(ocrAsset(fileName)) });
        }
      },
    }],
    define: { __JUDGE_PHOTO_ENABLED__: JSON.stringify(judgePhoto), __BROWSER_OCR__: JSON.stringify(browserOcr) },
    server: {
      port: 5188,
      ...(judgePhoto ? { host: '127.0.0.1' } : {}),
      // Live reading: forward /api to the local key-holding proxy
      // (`node scripts/live-server.ts`). The key never reaches the browser.
      proxy: {
        '/api/health': localProxy,
        '/api/extract': localProxy,
        '/api/translate-card': localProxy,
        '/api/stack/classify': localProxy,
        '/api/stack/summarize': localProxy,
        '/api/stack/ask': localProxy,
        ...(judgePhoto || browserOcr ? { '/api/photo': localProxy, '/api/case/read': localProxy } : {}),
      },
    },
  };
});
