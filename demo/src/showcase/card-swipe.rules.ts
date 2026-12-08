// 메인 스레드와 그리기 모듈은 같은 규칙을 쓴다. 그리기 모듈은 쇼케이스를 열 때 따로 가져오므로, 둘이 함께 쓰는 값은 여기에 둔다.

import type { Rect } from 'fullrate';

// 이 거리를 넘겨 놓으면 넘긴다. 손을 뗄 때의 판정과 표시가 같은 값을 쓰게 메인 스레드도 이 함수로 구한다.
function thresholdOf(card: Rect) {
  return card.width * 0.4;
}

export { thresholdOf };
