// Which way the next section change goes, so the page transition can slide
// the right way: 1 = to a section on the right, -1 = to the left, 0 = plain fade.
// Set right before navigating; read (and reset) once by RouteTransition.
let pending = 0;

export function setNavDirection(dir) {
  pending = Math.sign(dir) || 0;
}

export function takeNavDirection() {
  const dir = pending;
  pending = 0;
  return dir;
}
