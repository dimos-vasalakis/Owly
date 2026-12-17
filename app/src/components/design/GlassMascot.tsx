import { useEffect, useRef, type CSSProperties } from 'react';
import { mountMascot, type AvatarMood, type AvatarState, type MountedAvatar, type ShapeName } from '../../avatar-gen/entry.ts';

/**
 * A live glass mascot (owl by default). Decorative unless `label` is set.
 * Size comes from CSS; state and mood changes ease in without remounting.
 * Without WebGL2 the oba runtime falls back to a flat drawing.
 */
export function GlassMascot({
  shape = 'owl',
  state = 'idle',
  mood = 'neutral',
  size,
  label = '',
  followPointer = true,
  color,
  className,
  style,
}: {
  shape?: ShapeName;
  state?: AvatarState;
  mood?: AvatarMood;
  size?: number;
  label?: string;
  followPointer?: boolean;
  /** Glass tint; defaults to the daylight silver in avatar-gen/entry.ts. */
  color?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const avatar = useRef<MountedAvatar | null>(null);

  useEffect(() => {
    if (!host.current) return;
    try {
      avatar.current = mountMascot(host.current, { shape, state, mood, label, followPointer, color });
    } catch {
      avatar.current = null;
    }
    return () => {
      avatar.current?.destroy();
      avatar.current = null;
    };
    // Shape, label, tint and pointer following are fixed for a mounted mascot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, label, followPointer, color]);

  useEffect(() => {
    avatar.current?.update({ state, mood });
  }, [state, mood]);

  return (
    <span
      ref={host}
      className={['glass-mascot', className].filter(Boolean).join(' ')}
      aria-hidden={label ? undefined : true}
      style={{ ...(size ? { width: size, height: size } : null), ...style }}
    />
  );
}
