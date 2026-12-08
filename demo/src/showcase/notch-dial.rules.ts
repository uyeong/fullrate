const DETENTS = 12;
const STEP = (Math.PI * 2) / DETENTS;

function nearestDetent(angle: number) {
  return Math.round(angle / STEP);
}

export { DETENTS, nearestDetent, STEP };
