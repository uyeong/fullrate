import { defineView } from 'fullrate';

import type { ViewContext } from 'fullrate';

// 손을 뗀 뒤의 움직임이다. 메인 스레드와 그리기 모듈이 같은 값으로 같은 위치를 계산한다.
interface Motion {
  from: number;
  to: number;
  velocity: number;
  at: number;
}

interface BottomSheetData {
  // 캔버스 기준 시트 기둥의 가로 위치와 너비
  column: { x: number; width: number };
  // 시트 윗변의 y 좌표다. 펼침, 절반, 접힘 순으로 커진다.
  snaps: number[];
  motion: Motion;
  // 누른 순간 시트 윗변의 위치다. 누르고 있지 않으면 null이다.
  grab: number | null;
}

const OMEGA = 18;
const ZETA = 0.82;
const OMEGA_D = OMEGA * Math.sqrt(1 - ZETA * ZETA);
const RADIUS = 22;
// 끝을 넘어 끌 때 시트가 더 갈 수 있는 거리의 상한(CSS 픽셀)
const STRETCH = 80;
const FONT =
  '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
const ROWS = [
  ['시청앞 정류장', '2분'],
  ['도서관 입구', '4분'],
  ['중앙시장 북문', '7분'],
  ['강변 공원', '9분'],
  ['새벽길 사거리', '12분'],
  ['구름다리 아래', '15분'],
  ['종점', '18분'],
];

// 닫힌 꼴의 감쇠 진동이다. 시각만 알면 위치가 정해지므로, 워커와 메인 스레드가 따로 계산해도 값이 같다.
function springAt({ from, to, velocity, at }: Motion, now: number) {
  const t = Math.max(0, now - at) / 1000;
  const a = from - to;
  const b = (velocity + ZETA * OMEGA * a) / OMEGA_D;
  const decay = Math.exp(-ZETA * OMEGA * t);
  const top =
    to + decay * (a * Math.cos(OMEGA_D * t) + b * Math.sin(OMEGA_D * t));
  const settled = decay * Math.hypot(a, b) < 0.25;
  return { top: settled ? to : top, settled };
}

// 양 끝을 넘으면 넘은 거리가 커질수록 덜 따라오게 해 고무줄처럼 느끼게 한다.
function band(over: number) {
  return (1 - 1 / ((over * 0.55) / STRETCH + 1)) * STRETCH;
}

function dragTop(snaps: number[], grab: number, offset: number) {
  const first = snaps[0] ?? 0;
  const last = snaps.at(-1) ?? 0;
  const raw = grab + offset;
  if (raw < first) {
    return first - band(first - raw);
  }
  if (raw > last) {
    return last + band(raw - last);
  }
  return raw;
}

function nearest(snaps: number[], top: number) {
  let best = 0;
  snaps.forEach((snap, index) => {
    if (Math.abs(snap - top) < Math.abs((snaps[best] ?? 0) - top)) {
      best = index;
    }
  });
  return best;
}

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function drawGuides(ctx: CanvasRenderingContext2D, data: BottomSheetData) {
  const { x, width } = data.column;
  ctx.save();
  ctx.strokeStyle = 'rgb(22 22 26 / 0.18)';
  ctx.setLineDash([4, 6]);
  for (const snap of data.snaps) {
    ctx.beginPath();
    ctx.moveTo(x, snap + 0.5);
    ctx.lineTo(x + width, snap + 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSheet(
  ctx: CanvasRenderingContext2D,
  data: BottomSheetData,
  top: number,
  { width: stageWidth, height }: ViewContext,
) {
  const { x, width } = data.column;
  const first = data.snaps[0] ?? 0;
  const half = data.snaps[1] ?? first;
  const lift = Math.min(1, Math.max(0, (half - top) / (half - first || 1)));
  ctx.fillStyle = `rgb(22 22 26 / ${0.32 * lift})`;
  ctx.fillRect(0, 0, stageWidth, height);
  ctx.save();
  ctx.shadowColor = 'rgb(22 22 26 / 0.18)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = -4;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(x, top, width, height - top + RADIUS, RADIUS);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgb(22 22 26 / 0.22)';
  ctx.beginPath();
  ctx.roundRect(x + width / 2 - 20, top + 10, 40, 5, 3);
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#16161a';
  ctx.font = `700 18px ${FONT}`;
  ctx.fillText('근처 정류장', x + 20, top + 44);
  ctx.fillStyle = '#6b6b76';
  ctx.font = `500 13px ${FONT}`;
  ctx.fillText('걸어서 20분 안에 있는 곳', x + 20, top + 66);
  ROWS.forEach(([name, minutes], index) => {
    const y = top + 104 + index * 56;
    if (y > height + 28) {
      return;
    }
    ctx.fillStyle = index === 0 ? '#ff5a1f' : '#e3e1dc';
    ctx.beginPath();
    ctx.arc(x + 32, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#16161a';
    ctx.font = `600 15px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(name ?? '', x + 52, y);
    ctx.fillStyle = '#6b6b76';
    ctx.font = `500 14px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(minutes ?? '', x + width - 20, y);
    ctx.textAlign = 'left';
  });
}

// 시트를 그린다. 끄는 동안에는 손가락을 따라가고, 손을 떼면 메인 스레드가 정한 움직임(motion)을 시각에 맞춰 그린다.
const view = defineView<
  { ctx: CanvasRenderingContext2D; size: ViewContext; offset: number },
  BottomSheetData
>({
  setup(context) {
    return { ctx: contextOf(context), size: context, offset: 0 };
  },
  frame(state, { now, frames, data }) {
    const { ctx, size } = state;
    if (!data) {
      return false;
    }
    const pointer = frames.sheet?.pointer;
    if (pointer) {
      state.offset = pointer.offset.y;
    }
    const dragging = data.grab !== null;
    const spring = springAt(data.motion, now);
    const top = dragging
      ? dragTop(data.snaps, data.grab ?? 0, state.offset)
      : spring.top;
    if (!dragging) {
      state.offset = 0;
    }
    ctx.clearRect(0, 0, size.width, size.height);
    drawGuides(ctx, data);
    drawSheet(ctx, data, top, size);
    return dragging || !spring.settled;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { dragTop, nearest, springAt, view };
export type { BottomSheetData, Motion };
