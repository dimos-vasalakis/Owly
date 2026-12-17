/**
 * The flat owl mark: the same silhouette as the glass owl (avatar-gen/gallery/owl.json),
 * drawn as a small static icon for buttons, the brand lockup and the favicon
 * (public/plainpaper-icon.svg). Decorative: pair it with visible text.
 */
export function OwlMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="8 6 84 88" aria-hidden="true" focusable="false">
      <path
        d="M50 86C48 89 45 91 41 91C37 91 35 89 34 87C25 84 19 75 19 62C19 52 21 45 24 39C22 32 18 22 13 12C21 15 29 20 35 25C40 23 45 24 50 29C55 24 60 23 65 25C71 20 79 15 87 12C82 22 78 32 76 39C79 45 81 52 81 62C81 75 75 84 66 87C65 89 63 91 59 91C55 91 52 89 50 86ZM45.5 51.5L50 61L54.5 51.5C52.5 52.8 47.5 52.8 45.5 51.5Z"
        fill="currentColor"
      />
      <ellipse cx="38.5" cy="43" rx="3.4" ry="7" fill="var(--owl-eye, #0b1024)" />
      <ellipse cx="61.5" cy="43" rx="3.4" ry="7" fill="var(--owl-eye, #0b1024)" />
    </svg>
  );
}
