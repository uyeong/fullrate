const DURATION = 180;
const FPS = 30;
// 트랙 가장자리에서 손가락까지의 세로 거리(CSS 픽셀)가 이 값을 넘을 때마다 한 단계씩 세밀해진다.
const ZONE_EDGES = [48, 112, 176];
const ZONES = [
  { factor: 1 },
  { factor: 1 / 2 },
  { factor: 1 / 4 },
  { factor: 1 / 8 },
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

export { DURATION, FPS, ZONE_EDGES, ZONES, clock, zoneOf };
