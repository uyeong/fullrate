import type { Rect } from 'fullrate';

// 손잡이 반지름만큼 트랙 안쪽으로 들인다. 0과 100에서도 손잡이가 요소 밖으로 나가지 않는다.
const INSET = 16;
const MIN = 0;
const MAX = 100;

type Thumb = 'low' | 'high';

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

// 값 하나가 움직이는 가로 길이다. 메인 스레드의 offset 환산과 그리기 모듈의 위치 계산이 같은 값을 써야 손잡이가 손가락과 맞는다.
function span(rect: Rect) {
  return Math.max(1, rect.width - INSET * 2);
}

function xOf(value: number, rect: Rect) {
  return rect.x + INSET + ((value - MIN) / (MAX - MIN)) * span(rect);
}

function valueAt(x: number, rect: Rect) {
  return clamp(
    MIN + ((x - rect.x - INSET) / span(rect)) * (MAX - MIN),
    MIN,
    MAX,
  );
}

function valueOfOffset(dx: number, rect: Rect) {
  return (dx / span(rect)) * (MAX - MIN);
}

// 두 손잡이가 겹쳐 있으면 거리가 같으므로, 누른 쪽 방향의 손잡이를 고른다.
function nearer(x: number, low: number, high: number, rect: Rect): Thumb {
  const lowX = xOf(low, rect);
  const highX = xOf(high, rect);
  if (lowX === highX) {
    return x < lowX ? 'low' : 'high';
  }
  return Math.abs(x - lowX) <= Math.abs(x - highX) ? 'low' : 'high';
}

export { clamp, INSET, MAX, MIN, nearer, valueAt, valueOfOffset, xOf };
export type { Thumb };
