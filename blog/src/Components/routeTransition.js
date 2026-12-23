import { useLocation, Routes } from 'react-router-dom';
import { useEffect, useRef, useState, cloneElement, isValidElement } from 'react';
import { takeNavDirection } from '../utils/navDirection.js';

// Must match the .route-transition-out-* animation duration in layout.css.
const OUT_MS = 200;

const CLASS_FOR = {
  out: { 1: 'out-next', '-1': 'out-prev', 0: 'fadeOut' },
  in: { 1: 'in-next', '-1': 'in-prev', 0: 'fadeIn' },
};

// Fades the old route out and the new one in. When the change has a
// direction (arrow keys, swipes, tab clicks), it slides instead: out the way
// the finger went, in from the other side. A swipe leaves the content
// already dragged sideways (inline style); the out-animation continues from
// there, and the inline style is cleared before the new route comes in.
const RouteTransition = ({ children }) => {
  const location = useLocation();
  const ref = useRef(null);
  const [displayLocation, setDisplayLocation] = useState(location);
  const [stage, setStage] = useState('in');
  const [dir, setDir] = useState(0);

  useEffect(() => {
    if (location.pathname !== displayLocation.pathname && stage !== 'out') {
      setDir(takeNavDirection());
      setStage('out');
    }
  }, [location, displayLocation, stage]);

  useEffect(() => {
    if (stage !== 'out') return;
    const timer = setTimeout(() => {
      const el = ref.current;
      if (el) {
        el.style.transform = '';
        el.style.opacity = '';
        el.style.transition = '';
      }
      setDisplayLocation(location);
      setStage('in');
    }, OUT_MS);
    return () => clearTimeout(timer);
  }, [stage, location]);

  const childrenWithLocation = isValidElement(children) && children.type === Routes
    ? cloneElement(children, { location: displayLocation })
    : children;

  return (
    <div ref={ref} className={`route-transition route-transition-${CLASS_FOR[stage][dir]}`}>
      {childrenWithLocation}
    </div>
  );
};

export default RouteTransition;
