import { useId, useMemo, type PointerEvent } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { cn } from '../../lib/cn';

/**
 * PlainPaper's owl struck on silver, after the reverse of the Athenian
 * tetradrachm: Athena's owl facing out of an incuse square, an olive sprig and
 * a crescent moon over its shoulder, and ΑΘΕ ("of the Athenians") beside it.
 * The flan is hand-irregular, the relief is lit by an SVG emboss, and the
 * legend ring is set like a seal ("Stamp" by @designali-in on 21st.dev, MIT).
 * The coin tilts toward the pointer; under reduced motion it stays flat.
 */

const OWL =
  'M50 86C48 89 45 91 41 91C37 91 35 89 34 87C25 84 19 75 19 62C19 52 21 45 24 39C22 32 18 22 13 12C21 15 29 20 35 25C40 23 45 24 50 29C55 24 60 23 65 25C71 20 79 15 87 12C82 22 78 32 76 39C79 45 81 52 81 62C81 75 75 84 66 87C65 89 63 91 59 91C55 91 52 89 50 86ZM45.5 51.5L50 61L54.5 51.5C52.5 52.8 47.5 52.8 45.5 51.5Z';

/** A struck coin is never a perfect circle: a deterministic wobble of the edge. */
function flanPath(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  const n = 72;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = r + Math.sin(a * 3 + 0.6) * 3.2 + Math.sin(a * 5 + 2.1) * 1.8 + Math.sin(a * 11) * 0.7;
    pts.push(`${(cx + Math.cos(a) * k).toFixed(1)},${(cy + Math.sin(a) * k).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}

export function OwlCoin({ size = 360, legend, className }: { size?: number; legend: string; className?: string }) {
  const uid = useId().replace(/:/g, '');
  const reduced = useReducedMotion();
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const rx = useSpring(useTransform(py, [0, 1], [14, -14]), { stiffness: 120, damping: 14 });
  const ry = useSpring(useTransform(px, [0, 1], [-18, 18]), { stiffness: 120, damping: 14 });
  const glareX = useTransform(px, [0, 1], ['20%', '80%']);
  const glareY = useTransform(py, [0, 1], ['15%', '85%']);
  const glare = useTransform(
    [glareX, glareY] as never,
    ([x, y]: string[]) => `radial-gradient(circle at ${x} ${y}, rgba(255,255,255,0.75), rgba(255,255,255,0) 45%)`,
  );
  const flan = useMemo(() => flanPath(200, 200, 186), []);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (reduced) return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width);
    py.set((e.clientY - r.top) / r.height);
  };
  const onLeave = () => {
    px.set(0.5);
    py.set(0.5);
  };

  return (
    <div
      className={cn('coin-float relative [perspective:1000px]', className)}
      style={{ width: size, height: size }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      <motion.div className="relative size-full [transform-style:preserve-3d]" style={reduced ? undefined : { rotateX: rx, rotateY: ry }}>
        <svg
          viewBox="0 0 400 400"
          className="size-full drop-shadow-[0_24px_28px_rgba(31,63,112,0.28)]"
          role="img"
          aria-label="A silver owl coin, after the Athenian tetradrachm: Athena's owl with an olive sprig, a crescent moon and the letters ΑΘΕ."
        >
          <defs>
            <radialGradient id={`${uid}-metal`} cx="38%" cy="30%" r="80%">
              <stop offset="0" stopColor="#fbfcfd" />
              <stop offset="0.45" stopColor="#d9dee5" />
              <stop offset="0.8" stopColor="#aab2bd" />
              <stop offset="1" stopColor="#8a94a3" />
            </radialGradient>
            <linearGradient id={`${uid}-relief`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.6" stopColor="#d3d9e1" />
              <stop offset="1" stopColor="#a5aebb" />
            </linearGradient>
            <filter id={`${uid}-emboss`} x="-10%" y="-10%" width="120%" height="120%">
              <feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="blur" />
              <feSpecularLighting in="blur" surfaceScale="3.5" specularConstant="0.85" specularExponent="16" lightingColor="#ffffff" result="spec">
                <feDistantLight azimuth="225" elevation="42" />
              </feSpecularLighting>
              <feComposite in="spec" in2="SourceAlpha" operator="in" result="lit" />
              <feComposite in="SourceGraphic" in2="lit" operator="arithmetic" k1="0" k2="1" k3="0.75" k4="0" result="shaded" />
              <feDropShadow dx="1.5" dy="2.5" stdDeviation="1.6" floodColor="#3d4757" floodOpacity="0.45" />
            </filter>
            <filter id={`${uid}-incuse`}>
              <feOffset dx="-2" dy="-3" />
              <feGaussianBlur stdDeviation="3" result="off" />
              <feComposite operator="out" in="SourceGraphic" in2="off" result="inv" />
              <feFlood floodColor="#5b6576" floodOpacity="0.55" />
              <feComposite operator="in" in2="inv" />
              <feComposite operator="over" in2="SourceGraphic" />
            </filter>
            <path id={`${uid}-ring`} d="M200 200m-152 0a152 152 0 1 1 304 0a152 152 0 1 1 -304 0" />
          </defs>

          {/* Flan, rim and pearl border */}
          <path d={flan} fill={`url(#${uid}-metal)`} />
          <path d={flan} fill="none" stroke="#7d8796" strokeOpacity="0.55" strokeWidth="2" />
          <circle cx="200" cy="200" r="172" fill="none" stroke="#7d8796" strokeOpacity="0.5" strokeWidth="3.2" strokeDasharray="0.1 9.4" strokeLinecap="round" />

          {/* The legend, set like a seal */}
          <text className="font-mono" fontSize="13.5" letterSpacing="3.2" fill="#4d5868" fillOpacity="0.85">
            <textPath href={`#${uid}-ring`} startOffset="0" textLength="948" lengthAdjust="spacing">
              {legend}
            </textPath>
          </text>

          {/* Incuse square */}
          <rect x="88" y="88" width="224" height="224" rx="34" fill="#c3cad4" filter={`url(#${uid}-incuse)`} />

          {/* Relief: owl, olive sprig, crescent, ΑΘΕ */}
          <g filter={`url(#${uid}-emboss)`} fill={`url(#${uid}-relief)`}>
            <path d={OWL} transform="translate(96 110) scale(1.9)" />
            <g transform="translate(98 118) rotate(-34) scale(0.85)">
              <path d="M0 28 C 14 22, 30 14, 46 2" fill="none" stroke="#c9d0d9" strokeWidth="3.2" strokeLinecap="round" />
              <ellipse cx="16" cy="14" rx="11" ry="4.2" transform="rotate(-38 16 14)" />
              <ellipse cx="30" cy="20" rx="11" ry="4.2" transform="rotate(28 30 20)" />
              <ellipse cx="34" cy="2" rx="10" ry="3.8" transform="rotate(-40 34 2)" />
              <circle cx="44" cy="10" r="3.6" />
            </g>
            <path d="M116 150a18 18 0 1 0 6 28a14 14 0 1 1 -6 -28z" />
            <text x="276" y="200" fontFamily="'Instrument Serif', Georgia, serif" fontSize="34" letterSpacing="1">
              <tspan x="276" dy="0">Α</tspan>
              <tspan x="276" dy="32">Θ</tspan>
              <tspan x="278" dy="32">Ε</tspan>
            </text>
          </g>
          {/* The owl's eyes: struck deep, as on the coin */}
          <g fill="#4a5466">
            <circle cx="169.2" cy="191.7" r="8" />
            <circle cx="212.9" cy="191.7" r="8" />
          </g>
          <g fill="#ffffff" fillOpacity="0.85">
            <circle cx="166.6" cy="188.6" r="2.4" />
            <circle cx="210.3" cy="188.6" r="2.4" />
          </g>
        </svg>
        {/* Moving glare across the metal */}
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[3%] rounded-full mix-blend-soft-light"
          style={{ background: glare }}
        />
      </motion.div>
    </div>
  );
}
