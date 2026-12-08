// styles.css의 :root와 같은 값을 캔버스와 워커에서도 쓸 수 있게 hex로 둔다.
const palette = {
  bg: '#1b1b1b',
  deep: '#141414',
  surface: '#232323',
  surface2: '#2a2a2a',
  line: '#303030',
  track: '#404040',
  ink: '#e8e8e8',
  muted: '#a0a0a0',
  faint: '#8c8c8c',
  // on은 강조색 위에 쓰는 글자색이다.
  accent: '#18c280',
  accentInk: '#4bd495',
  accentSoft: '#003821',
  accentDeep: '#05160d',
  on: '#05160d',
  amber: '#edb345',
  blue: '#67aaed',
  red: '#fd736d',
} as const;

function alpha(hex: string, value: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${value})`;
}

export { alpha, palette };
