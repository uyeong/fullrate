// 메인 스레드와 그리기 모듈은 같은 규칙을 쓴다. 그리기 모듈은 쇼케이스를 열 때 따로 가져오므로, 둘이 함께 쓰는 값은 여기에 둔다.

const DETENTS = 12;
const STEP = (Math.PI * 2) / DETENTS;

function nearestDetent(angle: number) {
  return Math.round(angle / STEP);
}

export { DETENTS, nearestDetent, STEP };
