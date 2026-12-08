import type { Rect } from 'fullrate';

const SLIDES = [
  { from: '#1e2a4a', to: '#3a5480' },
  { from: '#8a4e2a', to: '#a87a3a' },
  { from: '#1b5e4c', to: '#3f8a6c' },
  { from: '#8a2f3e', to: '#a8564a' },
  { from: '#141414', to: '#2e2a3c' },
];
const PEEK = 40;
const GAP = 16;

// 손을 뗄 때의 판정과 그리기가 같은 간격을 쓰게 메인 스레드도 이 함수로 구한다.
function slideOf(area: Rect): Rect {
  const width = Math.min(area.width - PEEK * 2, 560);
  return { ...area, x: area.x + (area.width - width) / 2, width };
}

export { GAP, SLIDES, slideOf };
