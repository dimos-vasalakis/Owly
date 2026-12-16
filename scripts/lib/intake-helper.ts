/**
 * Shared access to the macOS Swift intake helper.
 *
 * The helper is built on demand with standard frameworks only. Async calls
 * are bounded by a timeout and kill the child process on expiry; temporary
 * input cleanup belongs to the caller.
 */
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SWIFT_SRC = join(ROOT, 'scripts/intake/main.swift');
const BIN = join(ROOT, '.build/plainpaper-intake');
const MAX_BUFFER = 32 * 1024 * 1024;

export interface HelperPhotoLine {
  start: number;
  end: number;
  rect: { x: number; y: number; width: number; height: number };
}

export interface HelperReply {
  ok?: boolean;
  error?: string;
  message?: string;
  text?: string;
  kind?: string;
  pages?: number;
  lines?: number | HelperPhotoLine[];
  characters?: number;
  average_confidence?: number;
  width?: number;
  height?: number;
  mime_type?: string;
  image_base64?: string;
  pdf?: string;
  png?: string;
  jpg?: string;
  rotated?: string;
  blank?: string;
  note?: string;
}

export class HelperTimeoutError extends Error {
  code = 'ocr_timeout' as const;
  constructor() {
    super('OCR timed out');
    this.name = 'HelperTimeoutError';
  }
}

export class HelperUnavailableError extends Error {
  code = 'tool_unavailable' as const;
  constructor() {
    super('Intake helper unavailable');
    this.name = 'HelperUnavailableError';
  }
}

export function ensureIntakeBinary(): void {
  if (existsSync(BIN) && (!existsSync(SWIFT_SRC) || statSync(BIN).mtimeMs >= statSync(SWIFT_SRC).mtimeMs)) return;
  mkdirSync(dirname(BIN), { recursive: true });
  try {
    execFileSync(
      'swiftc',
      [
        '-O',
        SWIFT_SRC,
        '-o',
        BIN,
        '-framework',
        'PDFKit',
        '-framework',
        'Vision',
        '-framework',
        'AppKit',
        '-framework',
        'ImageIO',
      ],
      { stdio: 'pipe' },
    );
  } catch {
    throw new HelperUnavailableError();
  }
}

export function runHelperSync(args: string[]): HelperReply {
  try {
    ensureIntakeBinary();
    const out = execFileSync(BIN, args, { encoding: 'utf8', maxBuffer: MAX_BUFFER });
    return JSON.parse(out) as HelperReply;
  } catch (error) {
    const err = error as { stdout?: string };
    if (err.stdout) {
      try {
        return JSON.parse(err.stdout) as HelperReply;
      } catch {
        // fall through
      }
    }
    return { ok: false, error: 'helper_failed', message: 'The local intake helper failed.' };
  }
}

export async function runHelperAsync(
  args: string[],
  opts: { timeoutMs: number; bin?: string },
): Promise<HelperReply> {
  const bin = opts.bin ?? BIN;
  if (!opts.bin) ensureIntakeBinary();
  return new Promise<HelperReply>((resolvePromise, reject) => {
    execFile(
      bin,
      args,
      {
        encoding: 'utf8',
        timeout: opts.timeoutMs,
        killSignal: 'SIGKILL',
        maxBuffer: MAX_BUFFER,
      },
      (error, stdout) => {
        if (error) {
          const err = error as NodeJS.ErrnoException & { killed?: boolean; signal?: string };
          if (err.killed || err.signal === 'SIGKILL' || err.code === 'ETIMEDOUT') {
            reject(new HelperTimeoutError());
            return;
          }
          if (typeof stdout === 'string' && stdout) {
            try {
              resolvePromise(JSON.parse(stdout) as HelperReply);
              return;
            } catch {
              // fall through
            }
          }
          reject(new HelperUnavailableError());
          return;
        }
        try {
          resolvePromise(JSON.parse(stdout) as HelperReply);
        } catch {
          reject(new HelperUnavailableError());
        }
      },
    );
  });
}
