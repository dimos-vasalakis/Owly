import { useEffect } from 'react';
import { motion, useInView, useReducedMotion, useSpring, useTransform, type MotionValue } from 'motion/react';
import { useRef } from 'react';
import { cn } from '../../lib/cn';

/**
 * A mechanical drum counter in a brushed-silver housing.
 * After "Mechanical Odometer" by @cipriantitire on 21st.dev (MIT): numerals
 * are printed on drums behind a window, only the last drum is driven and the
 * rest carry, so 099 to 100 rolls three drums over together. PlainPaper's
 * version counts up once when it scrolls into view and matches the silver of
 * the owl coin. Screen readers get the value and label as plain text.
 */
const DRUM = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

function Drum({ total, place }: { total: MotionValue<number>; place: number }) {
  // Turns of this drum: the units drum turns once per unit, the tens drum once per ten.
  const y = useTransform(total, (v) => {
    const step = 10 ** place;
    const whole = Math.floor(v / step);
    // Higher drums only move during the last unit before they turn (the carry):
    // the tens drum rolls while the units roll 9 → 0, the hundreds while 99 → 100.
    const carry = place === 0 ? v - whole : Math.max(0, (v % step) - (step - 1));
    const pos = ((whole % 10) + carry) % 10.0001;
    return `${-pos * 10 / 1.1}%`;
  });
  return (
    <span className="odo-drum relative block h-[1.15em] w-[0.72em] overflow-hidden">
      <motion.span className="absolute inset-x-0 top-0 flex flex-col" style={{ y }}>
        {DRUM.map((d, i) => (
          <span key={i} className="flex h-[1.15em] items-center justify-center">
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  );
}

export function MechanicalOdometer({
  value,
  digits = 3,
  label,
  className,
}: {
  value: number;
  digits?: number;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -15% 0px' });
  const reduced = useReducedMotion();
  const total = useSpring(reduced ? value : 0, { stiffness: 38, damping: 16, mass: 1.2 });

  useEffect(() => {
    if (reduced) total.jump(value);
    else if (inView) total.set(value);
  }, [inView, reduced, value, total]);

  return (
    <div ref={ref} className={cn('odo inline-flex flex-col items-center gap-2 rounded-[14px] px-4 pt-3 pb-2.5', className)}>
      <span className="sr-only">
        {value} {label}
      </span>
      <span aria-hidden="true" className="relative flex items-center gap-3">
        <span className="odo-screw" />
        <span className="odo-window flex gap-[3px] rounded-[6px] p-[3px] font-mono text-[2.75rem] leading-none font-medium text-white">
          {Array.from({ length: digits }, (_, i) => (
            <Drum key={i} total={total} place={digits - 1 - i} />
          ))}
        </span>
        <span className="odo-screw" />
      </span>
      <span aria-hidden="true" className="flex w-full items-center gap-2 text-[0.6875rem] font-semibold tracking-[0.22em] text-ink-2 uppercase">
        <span className="h-px flex-1 bg-ink/30" />
        {label}
        <span className="h-px flex-1 bg-ink/30" />
      </span>
    </div>
  );
}
