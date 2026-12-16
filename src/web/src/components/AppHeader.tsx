import { useEffect, useId, useRef, useState } from 'react';
import type { DisplayPrefs } from '../hooks/useDisplayPrefs';
import { LogoMark, SlidersIcon } from './icons';

/**
 * Top bar: brand and a display-settings popover with two
 * switches. Escape and outside click close it; focus returns to the trigger.
 */
export function AppHeader({
  prefs,
  onHome,
  inCaseView = false,
}: {
  prefs: DisplayPrefs;
  onHome: () => void;
  inCaseView?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    function onPointer(e: PointerEvent) {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !triggerRef.current?.contains(t)) setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    panelRef.current?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a
          className="brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onHome();
          }}
        >
          <LogoMark />
          <span className="brand-word">PlainPaper</span>
        </a>

        <div className="topbar-actions">
          {inCaseView ? (
            <button type="button" className="btn btn--ghost" onClick={onHome}>
              Single letter
            </button>
          ) : null}
          <div className="popover-anchor">
            <button
              ref={triggerRef}
              type="button"
              className="btn btn--ghost"
              aria-expanded={open}
              aria-controls={`${id}-display`}
              onClick={() => setOpen((v) => !v)}
            >
              <SlidersIcon /> Display
            </button>
            {open ? (
              <div ref={panelRef} id={`${id}-display`} className="popover" role="group" aria-label="Display settings">
                <div className="popover-label">Display</div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.highContrast}
                  className="switch-row"
                  onClick={prefs.toggleContrast}
                >
                  <span className="switch-row-text">
                    High contrast
                    <small>White on black, stronger outlines</small>
                  </span>
                  <span className="switch" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.largeText}
                  className="switch-row"
                  onClick={prefs.toggleLargeText}
                >
                  <span className="switch-row-text">
                    Larger text
                    <small>Scales the whole page by 20%</small>
                  </span>
                  <span className="switch" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
