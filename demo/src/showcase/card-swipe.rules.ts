import type { Rect } from 'fullrate';

// 손을 뗄 때의 판정과 표시가 같은 값을 쓰게 메인 스레드도 이 함수로 구한다.
function thresholdOf(card: Rect) {
  return card.width * 0.4;
}

export { thresholdOf };
