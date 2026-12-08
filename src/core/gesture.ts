import type { Axis, Lock, Point } from '../drivers/Driver';

interface Judgement {
  offset: Point;
  lock: Lock | null;
  // 누른 뒤로 한 번이라도 슬롭을 넘었는지. 넘었으면 탭이 아니다.
  dragged: boolean;
}

const START: Judgement = { offset: { x: 0, y: 0 }, lock: null, dragged: false };

function lockFor(
  axis: Axis,
  previous: Lock | null,
  dragged: boolean,
  dx: number,
  dy: number,
) {
  if (axis !== 'either' || previous !== null || !dragged) {
    return previous;
  }
  return Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
}

// 누른 곳에서 움직인 거리(dx, dy)를 축 설정에 맞는 offset으로 바꾼다.
// 'either'는 슬롭을 처음 넘는 순간 더 많이 움직인 축으로 잠그고, 그 전에는 offset을 0으로 둔다.
function judge(
  axis: Axis,
  previous: Judgement,
  dx: number,
  dy: number,
  slop: number,
): Judgement {
  const dragged = previous.dragged || Math.hypot(dx, dy) > slop;
  const lock = lockFor(axis, previous.lock, dragged, dx, dy);
  const useX = axis === 'both' || axis === 'x' || lock === 'x';
  const useY = axis === 'both' || axis === 'y' || lock === 'y';
  return { offset: { x: useX ? dx : 0, y: useY ? dy : 0 }, lock, dragged };
}

export { judge, START };
export type { Judgement };
