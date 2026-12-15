import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Modal } from 'semantic-ui-react';
import { loadData, getImagePath, pastelColorForIndex } from '../utils/general.js';

// Internal sections, in tab order. 'places' is parked for now (route and
// component still exist, just not linked) - add it back here to show it.
export const NAV_ITEMS = ['blog', 'reviews', 'postboxes', 'metro', /* 'places', */ 'noises', 'listening', 'research'];

// The right-most tab leaves the site.
const RSS_URL = 'https://rss.shervn.com';

export const DEFAULT_SECTION = 'postboxes';

// Single posts live at /<type>/<uuid>, and a review's type is singular
// (/review/<uuid>) while its tab is /reviews.
const SECTION_ALIASES = { review: 'reviews' };

export function sectionFromPath(pathname) {
  const first = pathname.split('/')[1];
  const section = SECTION_ALIASES[first] || first;
  return NAV_ITEMS.includes(section) ? section : DEFAULT_SECTION;
}

const Asterisk = (props) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
    <rect x="10.6" y="2" width="2.8" height="20" rx="1.4" />
    <rect x="10.6" y="2" width="2.8" height="20" rx="1.4" transform="rotate(60 12 12)" />
    <rect x="10.6" y="2" width="2.8" height="20" rx="1.4" transform="rotate(120 12 12)" />
  </svg>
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

const ThemeButton = ({ dark, onToggle, className }) => (
  <button
    type="button"
    className={`icon-btn theme-btn ${className}`}
    onClick={onToggle}
    aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
    aria-pressed={dark}
  >
    {dark ? <SunIcon /> : <MoonIcon />}
  </button>
);

// Pastel chip that slides under the active tab.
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

// Swipe: a mostly-horizontal, fairly quick flick.
const SWIPE_MIN_DX = 60;
const SWIPE_MAX_MS = 700;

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
      if (next) navigate(`/${next}`);
    };

    const onKey = (e) => {
      if (e.defaultPrevented || dialogOpen()) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (isTyping(document.activeElement)) return;
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };

    let start = null;
    const onTouchStart = (e) => {
      const t = e.touches[0];
      start = e.touches.length === 1 && !dialogOpen() && !inHorizontalScroller(e.target)
        ? { x: t.clientX, y: t.clientY, time: Date.now() }
        : null;
    };
    const onTouchEnd = (e) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const quick = Date.now() - start.time < SWIPE_MAX_MS;
      start = null;
      if (quick && Math.abs(dx) > SWIPE_MIN_DX && Math.abs(dx) > 1.5 * Math.abs(dy)) {
        go(dx < 0 ? 1 : -1); // finger moves left -> next section
      }
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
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
        {/* Phones: the toggle sits beside the title, since the tab row scrolls */}
        <ThemeButton dark={dark} onToggle={onToggleTheme} className="theme-btn--brand" />
      </div>

      <nav className="tabs" ref={tabsRef} aria-label="Main navigation">
        <span className="tab-indicator" ref={indicatorRef} aria-hidden="true" />
        {NAV_ITEMS.map((item, index) => (
          <Link
            key={item}
            to={`/${item}`}
            className="tab"
            data-active={active === item}
            data-color={pastelColorForIndex(index)}
            aria-current={active === item ? 'page' : undefined}
          >
            {item}
          </Link>
        ))}
        <a className="tab" href={RSS_URL}>
          readr<ArrowUpRight />
        </a>
        <span className="tabs-sep" aria-hidden="true" />
        <ThemeButton dark={dark} onToggle={onToggleTheme} className="theme-btn--tabs" />
      </nav>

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
