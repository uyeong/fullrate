interface ReadTiming {
  // 마지막 rAF 타임스탬프. 화면이 바뀌는 시각(vsync)의 기준점이다.
  vsync: number;
  // 바로 앞에서 읽으려고 잡았던 시각
  previous: number;
  // 읽기 간격(ms). 화면 한 프레임을 samplesPerFrame으로 나눈 값이다.
  slot: number;
  // vsync보다 얼마나 먼저 읽을지(ms)
  lead: number;
}

// 다음에 스크롤 위치를 읽을 시각을 vsync 격자에 맞춘다. 격자 칸마다 lead만큼 앞서 읽는다.
// iOS는 performance.now()를 1ms 단위로 내려 준다. 그래서 타이머가 방금 읽은 칸 안에서 깨어난 것처럼 보일 수 있다.
// 같은 칸을 두 번 읽지 않도록, 앞 읽기에서 반 칸 이상 지난 시각부터 다음 칸을 찾는다.
function nextReadAt(now: number, { vsync, previous, slot, lead }: ReadTiming) {
  const earliest = Math.max(now, previous + slot / 2);
  return vsync + Math.ceil((earliest - vsync + lead) / slot) * slot - lead;
}

export { nextReadAt };
export type { ReadTiming };
