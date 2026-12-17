import { useEffect, useId, useRef, type CSSProperties } from 'react';
import {
  IRIS_R,
  OWL_BEAK,
  OWL_BODY,
  OWL_BROWS,
  OWL_CHEST,
  OWL_EYES,
  OWL_FACE,
  OWL_TOES,
  OWL_WINGS,
  OWL_WING_FEATHERS,
  PUPIL_R,
  chevron,
} from './owl-art';
import '../../styles/owl.css';

/**
 * What the owl is doing. `working` reads left to right, `thinking` looks up,
 * `waiting` tilts its head at you, `blocked` frowns with half-closed eyes and
 * `done` smiles with its eyes and hops. A happy mood smiles too.
 */
export type OwlState = 'idle' | 'thinking' | 'working' | 'waiting' | 'blocked' | 'done';
export type OwlMood = 'neutral' | 'happy';

/**
 * PlainPaper's mascot: a white owl drawn in SVG (geometry in owl-art.ts).
 * It blinks, breathes and, unless `followPointer` is off, looks toward the
 * pointer. Decorative unless `label` is set. Size comes from `size` or CSS.
 * Under prefers-reduced-motion it holds still.
 */
export function OwlMascot({
  state = 'idle',
  mood = 'neutral',
  size,
  label = '',
  followPointer = true,
  className,
  style,
}: {
  state?: OwlState;
  mood?: OwlMood;
  size?: number;
  label?: string;
  followPointer?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const uid = useId().replace(/:/g, '');
  const host = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el || !followPointer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      frame = 0;
      if (!last) return;
      const r = el.getBoundingClientRect();
      const reach = Math.max(260, r.width * 3);
      const clamp = (v: number) => Math.max(-1, Math.min(1, v));
      el.style.setProperty('--owl-x', clamp((last.clientX - (r.left + r.width / 2)) / reach).toFixed(3));
      el.style.setProperty('--owl-y', clamp((last.clientY - (r.top + r.height * 0.4)) / reach).toFixed(3));
    };
    const onMove = (e: PointerEvent) => {
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [followPointer]);

  const happy = mood === 'happy' || state === 'done';
  const id = (name: string) => `${uid}-${name}`;

  return (
    <span
      ref={host}
      className={['owl-mascot', className].filter(Boolean).join(' ')}
      data-state={state}
      data-happy={happy || undefined}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      style={{ ...(size ? { width: size, height: size } : null), ...style }}
    >
      <svg viewBox="8 4 84 92" width="100%" height="100%" focusable="false" aria-hidden="true">
        <defs>
          <radialGradient id={id('body')} cx="0.38" cy="0.28" r="0.85">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.55" stopColor="#f6f8fb" />
            <stop offset="1" stopColor="#d8dfe9" />
          </radialGradient>
          <radialGradient id={id('face')} cx="0.5" cy="0.45" r="0.6">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#eef2f7" />
          </radialGradient>
          <linearGradient id={id('wing')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#eef2f7" />
            <stop offset="1" stopColor="#d2d9e4" />
          </linearGradient>
          <radialGradient id={id('iris')} cx="0.45" cy="0.4" r="0.6">
            <stop offset="0" stopColor="#ffe27a" />
            <stop offset="0.7" stopColor="#f7bd3a" />
            <stop offset="1" stopColor="#e39a1c" />
          </radialGradient>
          <clipPath id={id('clip')}>
            <path d={OWL_BODY} />
          </clipPath>
          {OWL_EYES.map(([cx, cy], i) => (
            <clipPath key={i} id={id(`eye${i}`)}>
              <circle cx={cx} cy={cy} r={IRIS_R + 0.7} />
            </clipPath>
          ))}
        </defs>

        <g className="owl-pose">
          <g className="owl-breath">
            {/* Feet first, so the body sits on them */}
            <g fill="#8f99aa">
              {OWL_TOES.map(([x, y], i) => (
                <ellipse key={i} cx={x} cy={y} rx="1.7" ry="2.7" />
              ))}
            </g>

            <path d={OWL_BODY} fill={`url(#${id('body')})`} />
            <g clipPath={`url(#${id('clip')})`}>
              <ellipse cx="50" cy="71" rx="19" ry="16" fill="#ffffff" opacity="0.85" />
              <g fill="none" stroke="#c4ccd8" strokeWidth="1.2" strokeLinecap="round">
                {OWL_CHEST.map((p, i) => (
                  <path key={i} d={chevron(p)} />
                ))}
              </g>
              {OWL_WINGS.map((d, i) => (
                <path key={i} d={d} fill={`url(#${id('wing')})`} stroke="#bcc5d2" strokeWidth="1" />
              ))}
              <g fill="none" stroke="#b5bfcd" strokeWidth="1.05" strokeLinecap="round">
                {OWL_WING_FEATHERS.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </g>
            </g>
            <path d={OWL_BODY} fill="none" stroke="#aab4c3" strokeWidth="1.2" strokeLinejoin="round" />

            {/* Face */}
            <path d={OWL_FACE} fill={`url(#${id('face')})`} stroke="#c8d0dc" strokeWidth="1.1" />
            <g className="owl-brows" fill="none" stroke="#b3bdcb" strokeWidth="1.5" strokeLinecap="round">
              {OWL_BROWS.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>

            <g className="owl-eyes-open">
              {OWL_EYES.map(([cx, cy], i) => (
                <g key={i}>
                  <circle cx={cx} cy={cy} r={IRIS_R} fill={`url(#${id('iris')})`} stroke="#262b35" strokeWidth="1.4" />
                  <g className="owl-pupil">
                    <circle cx={cx} cy={cy} r={PUPIL_R} fill="#10141d" />
                    <circle cx={cx - 1.9} cy={cy - 2.1} r="1.6" fill="#ffffff" />
                    <circle cx={cx + 1.6} cy={cy + 1.7} r="0.7" fill="#ffffff" opacity="0.8" />
                  </g>
                  <g clipPath={`url(#${id(`eye${i}`)})`}>
                    <rect className="owl-lid" x={cx - IRIS_R - 1} y={cy - IRIS_R - 1} width={2 * IRIS_R + 2} height={2 * IRIS_R + 2} fill="#f3f6fa" />
                    <rect className="owl-lid-low" x={cx - IRIS_R - 1} y={cy - IRIS_R - 1} width={2 * IRIS_R + 2} height={2 * IRIS_R + 2} fill="#f3f6fa" />
                  </g>
                </g>
              ))}
            </g>

            <path d={OWL_BEAK} fill="#4a5262" />
          </g>
        </g>
      </svg>
    </span>
  );
}
