// 데모의 색이다. CSS 토큰(styles.css의 :root)과 같은 값을 캔버스에서도 쓸 수 있게 hex로 둔다.
// 워커에서도 가져다 쓰므로 DOM에 기대지 않는다.
const palette = {
  // 무대 바탕과 그 위의 면
  bg: '#1b1b1b',
  deep: '#141414',
  surface: '#232323',
  surface2: '#2a2a2a',
  line: '#303030',
  track: '#404040',
  // 글자
  ink: '#e8e8e8',
  muted: '#a0a0a0',
  faint: '#8c8c8c',
  // 강조색과 그 변형. on은 강조색 위에 쓰는 글자색이다.
  accent: '#18c280',
  accentInk: '#4bd495',
  accentSoft: '#003821',
  accentDeep: '#05160d',
  on: '#05160d',
  // 드물게 쓰는 보조색
  amber: '#edb345',
  blue: '#67aaed',
  red: '#fd736d',
} as const;

// '#rrggbb'를 투명도가 있는 rgba 문자열로 바꾼다.
function alpha(hex: string, value: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${value})`;
}

export { alpha, palette };
