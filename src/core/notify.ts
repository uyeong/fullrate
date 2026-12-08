// 리스너마다 복사본을 넘겨, 한 리스너가 고친 값이 다른 리스너와 그리기에 보이지 않게 한다.
// 앱의 리스너가 던진 오류는 받아서 알린다. 그대로 두면 프레임 시계가 다음 프레임을 예약하지 못해 모든 입력이 멈춘다.
function notify<T>(listeners: Iterable<(value: T) => void>, value: T) {
  for (const listener of [...listeners]) {
    try {
      listener(structuredClone(value));
    } catch (error) {
      console.error('fullrate: an onFrame listener threw.', error);
    }
  }
}

export { notify };
