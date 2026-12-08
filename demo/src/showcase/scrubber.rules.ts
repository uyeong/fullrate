// 메인 스레드와 그리기 모듈은 같은 규칙을 쓴다. 그리기 모듈은 쇼케이스를 열 때 따로 가져오므로, 둘이 함께 쓰는 값은 여기에 둔다.

const DURATION = 180;
// 트랙 가장자리에서 손가락까지의 세로 거리(CSS 픽셀)가 이 값을 넘을 때마다 한 단계씩 세밀해진다.
const ZONE_EDGES = [48, 112, 176];
const ZONES = [
  { factor: 1, label: '1x 기본' },
  { factor: 1 / 2, label: '1/2x 세밀' },
  { factor: 1 / 4, label: '1/4x 더 세밀' },
  { factor: 1 / 8, label: '1/8x 가장 세밀' },
];

function zoneOf(distance: number) {
  return ZONE_EDGES.filter((edge) => distance >= edge).length;
}

function clock(seconds: number) {
  const whole = Math.floor(seconds);
  const mm = String(Math.floor(whole / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export { DURATION, ZONE_EDGES, ZONES, clock, zoneOf };
