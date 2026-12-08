interface ReadTiming {
  // 마지막 rAF 타임스탬프다.
  vsync: number;
  previous: number;
  slot: number;
  lead: number;
}

// vsync 격자 칸마다 lead만큼 앞서 읽는다.
// iOS는 performance.now()를 1ms 단위로 내려 준다. 그래서 타이머가 방금 읽은 칸 안에서 깨어난 것처럼 보일 수 있다.
// 같은 칸을 두 번 읽지 않도록, 앞 읽기에서 반 칸 이상 지난 시각부터 다음 칸을 찾는다.
function nextReadAt(now: number, { vsync, previous, slot, lead }: ReadTiming) {
  const earliest = Math.max(now, previous + slot / 2);
  return vsync + Math.ceil((earliest - vsync + lead) / slot) * slot - lead;
}

export { nextReadAt };
export type { ReadTiming };
