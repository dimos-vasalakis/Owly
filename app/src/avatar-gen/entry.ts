/**
 * PlainPaper's mascots on the open-bot-avatar ("oba", MIT, see oba/LICENSE).
 *
 * oba draws a bot from one silhouette path in a 0 0 100 100 box plus an eye
 * pair, and gives it volume, gaze, blinking and states at runtime. PlainPaper
 * ships two shapes: the owl (the product's face) and a receipt (the paper it
 * reads). Both are rendered as clear glass over the Nocturne ground.
 */
import { validateAvatar, type AvatarDefinition, type AvatarMood, type AvatarState } from './oba/index.ts';
import { mountAvatar, type MountedAvatar } from './oba/dom/index.ts';
import { glass } from './oba/dom/materials/glass.ts';
import owl from './gallery/owl.json';
import receipt from './gallery/receipt.json';

function load(raw: unknown): AvatarDefinition {
  const result = validateAvatar(raw);
  if (!result.ok) throw new Error(`Invalid avatar definition: ${result.errors.join('; ')}`);
  return result.value;
}

export const SHAPES = {
  owl: load(owl),
  receipt: load(receipt),
} as const;

export type ShapeName = keyof typeof SHAPES;
export type { AvatarMood, AvatarState, MountedAvatar };

export interface MountOptions {
  shape?: ShapeName;
  state?: AvatarState;
  mood?: AvatarMood;
  /** Glass tint. Near-white reads as clear glass on the gradient. */
  color?: string;
  followPointer?: boolean;
  /** Accessible name; "" (default) keeps the mascot decorative. */
  label?: string;
}

export function mountMascot(host: HTMLElement, options: MountOptions = {}): MountedAvatar {
  return mountAvatar(host, {
    definition: SHAPES[options.shape ?? 'owl'],
    color: options.color ?? '#f4f6fb',
    material: glass,
    state: options.state ?? 'idle',
    mood: options.mood ?? 'neutral',
    followPointer: options.followPointer ?? true,
    label: options.label ?? '',
  });
}
