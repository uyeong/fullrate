// 메인 스레드와 그리기 모듈은 같은 규칙을 쓴다. 그리기 모듈은 쇼케이스를 열 때 따로 가져오므로, 둘이 함께 쓰는 값은 여기에 둔다.

const COUNT = 24;
const INITIAL = 9;

function label(index: number) {
  return String(index).padStart(2, '0');
}

export { COUNT, INITIAL, label };
