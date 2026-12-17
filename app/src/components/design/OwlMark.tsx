import { IRIS_R, OWL_BEAK, OWL_BODY, OWL_EYES, PUPIL_R } from './owl-art';

/**
 * The flat owl mark: the mascot's silhouette (owl-art.ts) with its two round
 * eyes and beak, drawn as a small static icon for buttons and the brand
 * lockup. The body takes `currentColor`; eyes and beak take --owl-eye.
 * Decorative: pair it with visible text.
 */
export function OwlMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="10 4 80 90" aria-hidden="true" focusable="false">
      <path d={OWL_BODY} fill="currentColor" />
      {OWL_EYES.map(([cx, cy]) => (
        <g key={cx}>
          <circle cx={cx} cy={cy} r={IRIS_R} fill="var(--owl-eye, #ffffff)" />
          <circle cx={cx} cy={cy} r={PUPIL_R} fill="currentColor" />
        </g>
      ))}
      <path d={OWL_BEAK} fill="var(--owl-eye, #ffffff)" />
    </svg>
  );
}
