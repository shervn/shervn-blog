import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Modal } from 'semantic-ui-react';
import { loadData, getImagePath, pastelColorForIndex } from '../utils/general.js';
import { setNavDirection } from '../utils/navDirection.js';

// Internal sections, in tab order. 'places' is parked for now (route and
// component still exist, just not linked) - add it back here to show it.
export const NAV_ITEMS = ['blog', 'reviews', 'postboxes', 'metro', /* 'places', */ 'noises', 'listening', 'research'];

// The right-most tab leaves the site.
const RSS_URL = 'https://rss.shervn.com';

export const DEFAULT_SECTION = 'postboxes';

// Paged sections redirect /blog -> /blog/page/1; link straight to the final
// URL so a section change is a single transition (and keeps its direction).
const PAGED = new Set(['blog', 'reviews', 'noises']);
export const sectionPath = (item) => (PAGED.has(item) ? `/${item}/page/1` : `/${item}`);

// Single posts live at /<type>/<uuid>, and a review's type is singular
// (/review/<uuid>) while its tab is /reviews.
const SECTION_ALIASES = { review: 'reviews' };

export function sectionFromPath(pathname) {
  const first = pathname.split('/')[1];
  const section = SECTION_ALIASES[first] || first;
  return NAV_ITEMS.includes(section) ? section : DEFAULT_SECTION;
}

// The font's own "*" glyph (hinted text renders crisper than a tiny SVG).
// It's centred on its visual middle via CSS so it spins in place.
const Asterisk = ({ className }) => (
  <span className={className} aria-hidden="true">
    <span className="asterisk-glyph">*</span>
  </span>
);

const SunIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
  </svg>
);

const MoonIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
  </svg>
);

const ArrowUpRight = () => (
  <svg className="tab-ext" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 17L17 7M8 7h9v9" />
  </svg>
);

const ThemeButton = ({ dark, onToggle }) => (
  <button
    type="button"
    className="icon-btn theme-btn"
    onClick={onToggle}
    aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
    aria-pressed={dark}
  >
    {dark ? <SunIcon /> : <MoonIcon />}
  </button>
);

// Pastel chip that slides under the active tab, blending to the tab's colour.
function useIndicator(tabsRef, indicatorRef, active) {
  const firstRun = useRef(true);

  useLayoutEffect(() => {
    const place = () => {
      const tabs = tabsRef.current;
      const ind = indicatorRef.current;
      const el = tabs?.querySelector('[data-active="true"]');
      if (!tabs || !ind || !el) return;
      ind.style.width = `${el.offsetWidth}px`;
      ind.style.transform = `translateX(${el.offsetLeft}px)`;
      ind.style.backgroundColor = el.dataset.color;
      // Keep the active tab visible when the row scrolls on phones.
      const { scrollLeft, clientWidth } = tabs;
      if (el.offsetLeft < scrollLeft || el.offsetLeft + el.offsetWidth > scrollLeft + clientWidth) {
        tabs.scrollTo({ left: el.offsetLeft - 12, behavior: firstRun.current ? 'auto' : 'smooth' });
      }
    };

    place();
    // Glide only after the first placement, so the chip doesn't fly in on load.
    if (firstRun.current) {
      requestAnimationFrame(() => indicatorRef.current?.classList.add('glide'));
      firstRun.current = false;
    }

    window.addEventListener('resize', place);
    // Web fonts change tab widths once they load.
    document.fonts?.ready.then(place);
    return () => window.removeEventListener('resize', place);
  }, [tabsRef, indicatorRef, active]);
}

// Swipe tuning. The content follows the finger (damped), and a swipe counts
// when it's long enough or quick enough; otherwise it springs back.
const AXIS_LOCK_PX = 10;        // movement before deciding sideways vs scroll
const DRAG_FOLLOW = 0.45;       // content moves this fraction of the finger
const DRAG_EDGE_FOLLOW = 0.12;  // ...and much less when there's no next section
const EDGE_GUARD_PX = 24;       // screen-edge swipes belong to the browser (back/forward)
const COMMIT_FRACTION = 0.22;   // of screen width
const COMMIT_MAX_PX = 110;
const FLICK_MIN_PX = 35;
const FLICK_SPEED = 0.45;       // px per ms

const content = () => document.querySelector('.route-transition');

function springBack() {
  const el = content();
  if (!el) return;
  el.style.transition = 'transform .25s cubic-bezier(.2,.8,.2,1), opacity .25s';
  el.style.transform = '';
  el.style.opacity = '';
  setTimeout(() => { el.style.transition = ''; }, 260);
}

// True if the touch began in something that scrolls sideways on its own
// (the tab row, carousels) - there a swipe means "scroll this", not "next tab".
function inHorizontalScroller(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

// A lightbox or modal is open: it owns the arrow keys / swipes (the postbox
// viewer uses them for photos).
function dialogOpen() {
  return !!document.querySelector('[aria-modal="true"], .ui.dimmer.active');
}

function isTyping(el) {
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

// ← / → keys and left/right swipes move between sections (not to rss).
function useSectionNavigation(active) {
  const navigate = useNavigate();

  useEffect(() => {
    const go = (step) => {
      const next = NAV_ITEMS[NAV_ITEMS.indexOf(active) + step];
      if (!next) return;
      setNavDirection(step);
      navigate(sectionPath(next));
    };

    const onKey = (e) => {
      if (e.defaultPrevented || dialogOpen()) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (isTyping(document.activeElement)) return;
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };

    let start = null;
    let axis = null;

    const onTouchStart = (e) => {
      const t = e.touches[0];
      const nearEdge = t.clientX < EDGE_GUARD_PX || t.clientX > window.innerWidth - EDGE_GUARD_PX;
      axis = null;
      start = e.touches.length === 1 && !nearEdge && !dialogOpen() && !inHorizontalScroller(e.target)
        ? { x: t.clientX, y: t.clientY, time: Date.now() }
        : null;
    };

    const onTouchMove = (e) => {
      if (!start) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (!axis) {
        if (Math.abs(dx) < AXIS_LOCK_PX && Math.abs(dy) < AXIS_LOCK_PX) return;
        axis = Math.abs(dx) > 1.2 * Math.abs(dy) ? 'x' : 'y';
      }
      if (axis !== 'x') return;
      if (e.cancelable) e.preventDefault(); // no vertical scroll mid-swipe
      const el = content();
      if (!el) return;
      const hasNeighbour = !!NAV_ITEMS[NAV_ITEMS.indexOf(active) + (dx < 0 ? 1 : -1)];
      const shift = dx * (hasNeighbour ? DRAG_FOLLOW : DRAG_EDGE_FOLLOW);
      el.style.transition = 'none';
      el.style.transform = `translateX(${shift}px)`;
      el.style.opacity = String(1 - Math.min(Math.abs(shift) / 400, 0.4));
    };

    const onTouchEnd = (e) => {
      if (!start) return;
      const wasSideways = axis === 'x';
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const speed = Math.abs(dx) / Math.max(Date.now() - start.time, 1);
      start = null;
      axis = null;
      if (!wasSideways) return;

      const step = dx < 0 ? 1 : -1; // finger moves left -> next section
      const far = Math.abs(dx) > Math.min(COMMIT_MAX_PX, window.innerWidth * COMMIT_FRACTION);
      const flick = Math.abs(dx) > FLICK_MIN_PX && speed > FLICK_SPEED;
      if ((far || flick) && NAV_ITEMS[NAV_ITEMS.indexOf(active) + step]) {
        go(step); // the page slides on from where the drag left it
      } else {
        springBack();
      }
    };

    const onTouchCancel = () => {
      if (start && axis === 'x') springBack();
      start = null;
      axis = null;
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [active, navigate]);
}

export default function TopBar({ theme, onToggleTheme }) {
  const location = useLocation();
  const active = sectionFromPath(location.pathname);
  const [metadata, setMetadata] = useState({});
  const [modalOpen, setModalOpen] = useState(false);
  const tabsRef = useRef(null);
  const indicatorRef = useRef(null);

  useEffect(() => { loadData(setMetadata, 'meta'); }, []);
  useIndicator(tabsRef, indicatorRef, active);
  useSectionNavigation(active);

  const dark = theme === 'dark';

  return (
    <header className="topbar">
      {/* Shrink-wraps to the tab row, so the title row spans exactly from
          the first tab's left edge to the last tab's right edge. */}
      <div className="topbar-inner">
      <div className="brand-row">
        <div className="brand">
          <button
            type="button"
            className="asterisk-btn"
            onClick={() => setModalOpen(true)}
            aria-label="Open Fozouni"
          >
            <Asterisk className="asterisk" />
          </button>
          <Link to={`/${DEFAULT_SECTION}`} className="titles">
            <h1>{metadata.name || 'shervn'}</h1>
            {metadata.subtitle && <div className="sub">{metadata.subtitle}</div>}
          </Link>
        </div>
        <ThemeButton dark={dark} onToggle={onToggleTheme} />
      </div>

      <nav className="tabs" ref={tabsRef} aria-label="Main navigation">
        <span className="tab-indicator" ref={indicatorRef} aria-hidden="true" />
        {NAV_ITEMS.map((item, index) => (
          <Link
            key={item}
            to={sectionPath(item)}
            className="tab"
            data-active={active === item}
            data-color={pastelColorForIndex(index)}
            aria-current={active === item ? 'page' : undefined}
            onClick={() => setNavDirection(index - NAV_ITEMS.indexOf(active))}
          >
            {item}
          </Link>
        ))}
        <a className="tab" href={RSS_URL}>
          readr<ArrowUpRight />
        </a>
      </nav>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        basic
        size="tiny"
        className="header-modal"
      >
        <Modal.Content onClick={() => setModalOpen(false)}>
          <img src={getImagePath('fozouni.jpg', 'header')} className="header-modal-image" alt="Fozouni" />
          {metadata.fozouniCaption && (
            <p dir="rtl" className="header-modal-caption">{metadata.fozouniCaption}</p>
          )}
        </Modal.Content>
      </Modal>
    </header>
  );
}
