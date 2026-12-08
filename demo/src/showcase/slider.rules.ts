import type { Point, Rect } from 'fullrate';

const MIN = 0;
const MAX = 100;
// 손잡이 반지름만큼 트랙 양 끝을 비워, 0과 100에서도 손잡이가 트랙 안에 들어오게 한다.
const INSET = 22;

function clamp(value: number) {
  return Math.min(MAX, Math.max(MIN, value));
}

function span(width: number) {
  return Math.max(1, width - INSET * 2);
}

function positionOf(value: number, track: Rect) {
  return track.x + INSET + ((value - MIN) / (MAX - MIN)) * span(track.width);
}

function pressBase(value: number, rect: Rect, point: Point) {
  if (Math.abs(point.x - positionOf(value, rect)) <= INSET) {
    return value;
  }
  const ratio = (point.x - rect.x - INSET) / span(rect.width);
  return clamp(MIN + ratio * (MAX - MIN));
}

function dragValue(base: number, offset: number, width: number) {
  return base + (offset / span(width)) * (MAX - MIN);
}

export { MAX, MIN, clamp, dragValue, positionOf, pressBase, span };
