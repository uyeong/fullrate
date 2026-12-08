// scroll 드라이버가 읽는 스크롤 거리는 손가락이 움직인 거리와 다를 수 있다.
// - 터치 슬롭: 브라우저는 손가락이 어느 정도 움직인 뒤에야 스크롤을 시작한다.
// - 끝단: 스크롤 영역 끝에 닿으면 스크롤이 멈추거나 바운스로 덜 움직인다.
// 그래서 축마다 손가락 거리(터치 이벤트)와 스크롤 거리의 차이를 보정값으로 잡아 두고,
// 보정값을 잡기 전이나 끝단에 있을 때는 손가락 거리를 그대로 쓴다.
interface AxisTracking {
  correction: number | null;
}

const UNCALIBRATED: AxisTracking = { correction: null };

// 터치 이벤트가 올 때 부른다. touch와 scroll은 같은 순간의 값이어야 보정값이 정확하다.
// 스크롤이 아직 시작하지 않았으면(scroll이 0) 보정값을 잡지 않는다. 끝단에 닿으면 보정값을 버리고 다시 잡는다.
function calibrate(
  state: AxisTracking,
  touch: number,
  scroll: number,
  edge: boolean,
): AxisTracking {
  if (edge) {
    return UNCALIBRATED;
  }
  if (state.correction !== null || scroll === 0) {
    return state;
  }
  return { correction: touch - scroll };
}

// 스크롤 위치를 읽을 때 부른다. touch는 마지막 터치 이벤트의 손가락 거리다.
function offsetOf(
  state: AxisTracking,
  touch: number,
  scroll: number,
  edge: boolean,
) {
  if (edge || state.correction === null) {
    return touch;
  }
  return scroll + state.correction;
}

export { calibrate, offsetOf, UNCALIBRATED };
export type { AxisTracking };
