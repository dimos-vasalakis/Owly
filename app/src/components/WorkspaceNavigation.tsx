import type { ReactNode, SVGProps } from 'react';
import type { AvatarMood, AvatarState } from '../avatar-gen/entry.ts';
import { GlassMascot } from './design/GlassMascot';

/** What the owl in the sidebar shows, derived from the current view. */
export interface OwlStatus {
  state: AvatarState;
  mood: AvatarMood;
  /** Short status line under the name, e.g. "Ready". Announced politely. */
  label: string;
}

type Section = 'letter' | 'case';

const stroke = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const satisfies SVGProps<SVGSVGElement>;

const HomeIcon = () => (
  <svg {...stroke}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></svg>
);
const PlusIcon = () => (
  <svg {...stroke}><path d="M12 5v14M5 12h14" /></svg>
);
const LetterIcon = () => (
  <svg {...stroke}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></svg>
);
const ScaleIcon = () => (
  <svg {...stroke}><path d="M12 4v16M7 20h10M5 7h14" /><path d="m5 7-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z" /></svg>
);

/**
 * The workspace chrome: a thin icon rail on the far left and a glass sidebar
 * inside the main panel with the live owl, its status, and the two ways in
 * (one letter, or a bill and its receipt). The rail repeats the sidebar's
 * actions as icon buttons and collapses away on small screens.
 */
export function WorkspaceRail({ onLanding, onNew, onCase }: { onLanding: () => void; onNew: () => void; onCase: () => void }) {
  return (
    <nav className="ws-rail" aria-label="Quick actions">
      <a
        className="ws-rail-btn"
        href="/"
        aria-label="PlainPaper home page"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          onLanding();
        }}
      >
        <HomeIcon />
      </a>
      <button type="button" className="ws-rail-btn" aria-label="Start a new check" onClick={onNew}>
        <PlusIcon />
      </button>
      <button type="button" className="ws-rail-btn" aria-label="Compare a bill and receipt" onClick={onCase}>
        <ScaleIcon />
      </button>
    </nav>
  );
}

export function WorkspaceSidebar({
  owl,
  section,
  onNew,
  onCase,
  footer,
}: {
  owl: OwlStatus;
  section: Section;
  onNew: () => void;
  onCase: () => void;
  footer?: ReactNode;
}) {
  return (
    <aside className="ws-side" aria-label="PlainPaper">
      <div className="ws-owl">
        <GlassMascot className="ws-owl-avatar" size={56} state={owl.state} mood={owl.mood} />
        <div className="ws-owl-text">
          <span className="ws-owl-name">PlainPaper</span>
          <span className="ws-owl-status" role="status">
            <span className="ws-dot" data-state={owl.state} aria-hidden="true" />
            {owl.label}
          </span>
        </div>
      </div>

      <button type="button" className="ws-new" onClick={onNew}>
        <PlusIcon /> <span className="ws-text">New check</span>
      </button>

      <nav className="ws-nav" aria-label="Checks">
        <p className="ws-nav-label">Checks</p>
        <button type="button" className="ws-nav-item" aria-current={section === 'letter' ? 'page' : undefined} onClick={onNew}>
          <LetterIcon /> <span className="ws-text">One letter</span>
        </button>
        <button type="button" className="ws-nav-item" aria-current={section === 'case' ? 'page' : undefined} onClick={onCase}>
          <ScaleIcon /> <span className="ws-text">Bill &amp; receipt</span>
        </button>
      </nav>

      {footer ? <div className="ws-side-foot">{footer}</div> : null}
    </aside>
  );
}
