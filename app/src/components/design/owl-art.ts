/**
 * PlainPaper's owl, drawn once in a 0 0 100 100 box and shared by the live
 * mascot (OwlMascot), the flat icon (OwlMark) and the favicon
 * (public/plainpaper-icon.svg, kept in step by hand).
 *
 * A front-facing owl: ear tufts, a heart-shaped facial disc around two large
 * round eyes, a short hooked beak, folded wings, chevron chest feathers and
 * feet gripping the perch.
 */

export const OWL_BODY =
  'M50 15C57 15 63 16 68 18C71 14 74 10 78 7C79 12 79 18 77.5 23C83.5 30 86 40 86 52C86 73 75 89 50 90C25 89 14 73 14 52C14 40 16.5 30 22.5 23C21 18 21 12 22 7C26 10 29 14 32 18C37 16 43 15 50 15Z';

/** The facial disc: two lobes meeting above and below the beak. */
export const OWL_FACE =
  'M50 31C45 26 37 25 31 27C24 30 21 37 22 44C23 52 30 57 38 57C43 57 47 55 50 58C53 55 57 57 62 57C70 57 77 52 78 44C79 37 76 30 69 27C63 25 55 26 50 31Z';

export const OWL_WINGS = [
  'M17 47C13 60 16 76 29 86C32 87 34 85 33 82C27 71 26 59 29.5 50C26.5 46 21 44.5 17 47Z',
  'M83 47C87 60 84 76 71 86C68 87 66 85 67 82C73 71 74 59 70.5 50C73.5 46 79 44.5 83 47Z',
] as const;

/** Feather edges on the folded wings. */
export const OWL_WING_FEATHERS = [
  'M19.5 60Q23.5 63.5 27.5 61.5',
  'M21 69Q25 72.5 28.5 70.5',
  'M24 77.5Q27.5 80.5 30.5 78.5',
  'M80.5 60Q76.5 63.5 72.5 61.5',
  'M79 69Q75 72.5 71.5 70.5',
  'M76 77.5Q72.5 80.5 69.5 78.5',
] as const;

/** Brow ridges running from the tufts down to the beak. */
export const OWL_BROWS = ['M26.5 31.5C33 27.5 42 28.5 48.6 35.5', 'M73.5 31.5C67 27.5 58 28.5 51.4 35.5'] as const;

export const OWL_BEAK = 'M46.8 49.5C48.5 48.2 51.5 48.2 53.2 49.5L50.6 56.2C50.3 57 49.7 57 49.4 56.2Z';

/** Chevron chest feathers, as [x, y] centres. */
export const OWL_CHEST: ReadonlyArray<readonly [number, number]> = [
  [44, 64], [56, 64],
  [38, 70.5], [50, 70.5], [62, 70.5],
  [44, 77], [56, 77],
  [50, 83],
];

export const chevron = ([x, y]: readonly [number, number]) => `M${x - 2.7} ${y}Q${x} ${y + 2.6} ${x + 2.7} ${y}`;

/** Three toes per foot, gripping below the body. */
export const OWL_TOES: ReadonlyArray<readonly [number, number]> = [
  [40.5, 89.6], [43.6, 90.4], [46.7, 89.6],
  [53.3, 89.6], [56.4, 90.4], [59.5, 89.6],
];

export const OWL_EYES: ReadonlyArray<readonly [number, number]> = [[38, 41], [62, 41]];
export const IRIS_R = 9;
export const PUPIL_R = 4.6;
