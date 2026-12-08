// 메인 스레드와 그리기 모듈은 같은 규칙을 쓴다. 그리기 모듈은 쇼케이스를 열 때 따로 가져오므로, 둘이 함께 쓰는 값은 여기에 둔다.

import type { Rect } from 'fullrate';

const SLIDES = [
  { label: '새벽', from: '#1e2a4a', to: '#3a5480' },
  { label: '아침', from: '#8a4e2a', to: '#a87a3a' },
  { label: '한낮', from: '#1b5e4c', to: '#3f8a6c' },
  { label: '노을', from: '#8a2f3e', to: '#a8564a' },
  { label: '밤', from: '#141414', to: '#2e2a3c' },
];
// 슬라이드 양옆으로 다음 장이 조금 보이게 남기는 폭이다.
const PEEK = 40;
const GAP = 16;

// 끄는 영역 가운데에 놓인 슬라이드 한 장의 자리다. 손을 뗄 때의 판정과 그리기가 같은 간격을 쓰게 메인 스레드도 이 함수로 구한다.
function slideOf(area: Rect): Rect {
  const width = Math.min(area.width - PEEK * 2, 560);
  return { ...area, x: area.x + (area.width - width) / 2, width };
}

export { GAP, SLIDES, slideOf };
