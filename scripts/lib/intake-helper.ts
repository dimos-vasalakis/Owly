/**
 * Shared access to the macOS Swift intake helper.
 *
 * CLI paths use the synchronous builder. The live server uses the async
 * builder: compilation is a bounded child process and never blocks the event
 * loop. The OCR timeout starts only after the helper binary is available.
 */
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { access, mkdir, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SWIFT_SRC = join(ROOT, 'scripts/intake/main.swift');
const BIN = join(ROOT, '.build/plainpaper-intake');
const MAX_BUFFER = 32 * 1024 * 1024;
const MAX_BUILD_BUFFER = 1024 * 1024;

export const DEFAULT_HELPER_BUILD_TIMEOUT_MS = 30_000;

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

export type HelperUnavailableReason = 'build_failed' | 'build_timeout' | 'helper_failed';

export class HelperUnavailableError extends Error {
  code = 'tool_unavailable' as const;
  reason: HelperUnavailableReason;
  constructor(reason: HelperUnavailableReason = 'helper_failed') {
    super(reason === 'build_timeout' ? 'Intake helper build timed out' : 'Intake helper unavailable');
    this.name = 'HelperUnavailableError';
    this.reason = reason;
  }
}

export interface HelperBuildOptions {
  bin?: string;
  sourcePath?: string;
  buildTimeoutMs?: number;
  swiftc?: string;
}

export interface RunHelperOptions extends HelperBuildOptions {
  timeoutMs: number;
}

function buildArgs(sourcePath: string, bin: string): string[] {
  return [
    '-O',
    sourcePath,
    '-o',
    bin,
    '-framework',
    'PDFKit',
    '-framework',
    'Vision',
    '-framework',
    'AppKit',
    '-framework',
    'ImageIO',
  ];
}

function tempOutputPath(bin: string): string {
  return join(
    dirname(bin),
    `.${basename(bin)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`,
  );
}

function binaryFreshSync(bin: string, sourcePath: string): boolean {
  if (!existsSync(bin)) return false;
  try {
    accessSync(bin, constants.X_OK);
  } catch {
    return false;
  }
  if (!existsSync(sourcePath)) return true;
  return statSync(bin).mtimeMs >= statSync(sourcePath).mtimeMs;
}

/** CLI-only synchronous builder. Server request paths use the async builder. */
export function ensureIntakeBinary(): void {
  if (binaryFreshSync(BIN, SWIFT_SRC)) return;
  mkdirSync(dirname(BIN), { recursive: true });
  const tempBin = tempOutputPath(BIN);
  try {
    const result = spawnSync('swiftc', buildArgs(SWIFT_SRC, tempBin), {
      stdio: 'pipe',
      timeout: DEFAULT_HELPER_BUILD_TIMEOUT_MS,
      killSignal: 'SIGKILL',
      detached: process.platform !== 'win32',
      maxBuffer: MAX_BUILD_BUFFER,
      encoding: 'utf8',
    });
    if (result.error || result.status !== 0) {
      if (result.pid && process.platform !== 'win32') {
        try {
          process.kill(-result.pid, 'SIGKILL');
        } catch {
          // already exited
        }
      }
      const err = result.error as (NodeJS.ErrnoException & { killed?: boolean; signal?: string }) | undefined;
      if (
        err?.killed ||
        err?.signal === 'SIGKILL' ||
        err?.code === 'ETIMEDOUT' ||
        result.signal === 'SIGKILL'
      ) {
        throw new HelperUnavailableError('build_timeout');
      }
      throw new HelperUnavailableError('build_failed');
    }
    renameSync(tempBin, BIN);
  } catch (error) {
    rmSync(tempBin, { force: true });
    if (error instanceof HelperUnavailableError) throw error;
    throw new HelperUnavailableError('build_failed');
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

class BuildTimeoutError extends Error {}

async function binaryFreshAsync(bin: string, sourcePath: string): Promise<boolean> {
  try {
    const binStat = await stat(bin);
    if (!binStat.isFile()) return false;
    await access(bin, constants.X_OK);
    const srcStat = await stat(sourcePath).catch(() => null);
    if (!srcStat) return true;
    return binStat.mtimeMs >= srcStat.mtimeMs;
  } catch {
    return false;
  }
}

function killBuildProcess(child: ChildProcess): void {
  if (child.pid && process.platform !== 'win32') {
    try {
      // swiftc is a driver that spawns swift-frontend/ld. A negative PID
      // targets the whole process group so timeout leaves no orphans.
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // fall back to the direct child below
    }
  }
  try {
    child.kill('SIGKILL');
  } catch {
    // already exited
  }
}

function runBuildProcess(swiftc: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise<void>((resolvePromise, reject) => {
    let settled = false;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout>;
    const child = execFile(
      swiftc,
      args,
      {
        maxBuffer: MAX_BUILD_BUFFER,
        detached: process.platform !== 'win32',
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!error) {
          resolvePromise();
          return;
        }
        if (timedOut) {
          reject(new BuildTimeoutError());
          return;
        }
        reject(error);
      },
    );
    timer = setTimeout(() => {
      timedOut = true;
      killBuildProcess(child);
    }, timeoutMs);
  });
}

const pendingBuilds = new Map<string, Promise<void>>();

/**
 * Build the helper asynchronously when missing or stale. Concurrent callers
 * for the same paths share one bounded child process.
 */
export function ensureIntakeBinaryAsync(opts: HelperBuildOptions = {}): Promise<void> {
  const bin = opts.bin ?? BIN;
  const sourcePath = opts.sourcePath ?? SWIFT_SRC;
  const swiftc = opts.swiftc ?? 'swiftc';
  const buildTimeoutMs = opts.buildTimeoutMs ?? DEFAULT_HELPER_BUILD_TIMEOUT_MS;
  const key = `${bin}\0${sourcePath}\0${swiftc}\0${buildTimeoutMs}`;
  const existing = pendingBuilds.get(key);
  if (existing) return existing;

  const pending = (async () => {
    if (await binaryFreshAsync(bin, sourcePath)) return;
    const tempBin = tempOutputPath(bin);
    try {
      await mkdir(dirname(bin), { recursive: true });
      await runBuildProcess(swiftc, buildArgs(sourcePath, tempBin), buildTimeoutMs);
      await rename(tempBin, bin);
      const built = await stat(bin).catch(() => null);
      if (!built || !built.isFile()) throw new HelperUnavailableError('build_failed');
      await access(bin, constants.X_OK);
    } catch (error) {
      if (error instanceof HelperUnavailableError) throw error;
      if (error instanceof BuildTimeoutError) throw new HelperUnavailableError('build_timeout');
      throw new HelperUnavailableError('build_failed');
    } finally {
      await rm(tempBin, { force: true });
    }
  })().finally(() => {
    pendingBuilds.delete(key);
  });

  pendingBuilds.set(key, pending);
  return pending;
}

export async function runHelperAsync(args: string[], opts: RunHelperOptions): Promise<HelperReply> {
  const bin = opts.bin ?? BIN;
  const needsBuild =
    opts.bin === undefined ||
    opts.sourcePath !== undefined ||
    opts.swiftc !== undefined ||
    opts.buildTimeoutMs !== undefined;
  if (needsBuild) {
    await ensureIntakeBinaryAsync({
      bin: opts.bin,
      sourcePath: opts.sourcePath,
      swiftc: opts.swiftc,
      buildTimeoutMs: opts.buildTimeoutMs,
    });
  }

  // The OCR timeout starts here, after the helper is available. Compilation
  // has its own bounded timeout in ensureIntakeBinaryAsync().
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
          reject(new HelperUnavailableError('helper_failed'));
          return;
        }
        try {
          resolvePromise(JSON.parse(stdout) as HelperReply);
        } catch {
          reject(new HelperUnavailableError('helper_failed'));
        }
      },
    );
  });
}
