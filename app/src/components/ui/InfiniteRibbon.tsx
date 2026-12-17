import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

/**
 * A strip that scrolls forever, pausing under reduced motion. `yellow` and
 * `ink` are bold tape laid at an angle; `line` is one quiet horizontal glass
 * line between hairlines, fading out at both ends. The second copy of the
 * content is hidden from screen readers.
 */
export function InfiniteRibbon({
  children,
  rotation = 0,
  duration = 40,
  reverse = false,
  tone = 'yellow',
  className,
}: {
  children: ReactNode;
  rotation?: number;
  duration?: number;
  reverse?: boolean;
  tone?: 'yellow' | 'ink' | 'line';
  className?: string;
}) {
  const line = tone === 'line';
  return (
    <div
      className={cn(
        'ribbon relative overflow-hidden',
        line
          ? 'ribbon--line w-full border-y border-ink/10 bg-white/60 py-3 backdrop-blur-md'
          : 'left-1/2 w-[120vw] -translate-x-1/2 py-2.5 shadow-[0_10px_30px_-12px_rgba(31,63,112,0.35)]',
        tone === 'yellow' && 'bg-hl text-ink',
        tone === 'ink' && 'bg-ink text-white',
        className,
      )}
      style={rotation ? { rotate: `${rotation}deg` } : undefined}
    >
      <div
        className="ribbon-track flex w-max"
        style={{ animationDuration: `${duration}s`, animationDirection: reverse ? 'reverse' : 'normal' }}
      >
        <div className="flex shrink-0 items-center">{children}</div>
        <div className="flex shrink-0 items-center" aria-hidden="true">
          {children}
        </div>
      </div>
    </div>
  );
}
