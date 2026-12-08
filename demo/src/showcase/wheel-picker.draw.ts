import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { ActivePointer, Rect, ViewContext } from 'fullrate';

// 손을 뗀 뒤의 움직임이다. 시각만 넣으면 위치를 구할 수 있는 식(임계 감쇠 스프링)으로 둔다.
// 그리기 모듈은 워커에서 돌고 메인 스레드로 값을 돌려줄 수 없다. 그래서 메인 스레드도 같은 식으로
// 지금 위치를 구해, 움직이는 도중에 누르면 그 자리를 base로 삼는다.
interface Motion {
  from: number;
  to: number;
  velocity: number;
  start: number;
  omega: number;
}

interface WheelPickerData {
  // 무대 기준 휠 영역
  area: Rect;
  // 누른 순간의 스크롤 위치(고무줄 보정 전)
  base: number;
  motion: Motion;
}

const COUNT = 24;
const ROW = 44;
const RADIUS = 110;
const MAX = (COUNT - 1) * ROW;
// 끝을 넘어 끌면 넘은 거리의 일부만 따라가고, 아무리 끌어도 이 거리(약 한 칸 반)를 넘지 않는다.
const LIMIT = ROW * 1.5;
// 끝을 넘기 시작할 때 따라가는 비율. 넘을수록 이 비율이 줄어든다.
const STIFFNESS = 0.55;
const FONT = '600 22px system-ui, sans-serif';

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

// iOS의 고무줄과 같은 꼴이다. 넘은 거리 x에 대해 LIMIT * (1 - 1 / (1 + STIFFNESS * x / LIMIT))만큼 따라간다.
function rubber(raw: number) {
  const edge = clamp(raw, 0, MAX);
  const over = Math.abs(raw - edge);
  const pulled = LIMIT * (1 - 1 / (1 + (STIFFNESS * over) / LIMIT));
  return edge + Math.sign(raw - edge) * pulled;
}

// rubber의 역함수다. 고무줄로 늘어난 채 다시 누르면, 그 자리에서 손가락을 이어 받는다.
function unrubber(visual: number) {
  const edge = clamp(visual, 0, MAX);
  const pulled = Math.min(Math.abs(visual - edge), LIMIT * 0.999);
  const over = (LIMIT / STIFFNESS) * (1 / (1 - pulled / LIMIT) - 1);
  return edge + Math.sign(visual - edge) * over;
}

function indexAt(position: number) {
  return clamp(Math.round(position / ROW), 0, COUNT - 1);
}

function motionAt(motion: Motion, now: number) {
  const t = Math.max(0, (now - motion.start) / 1000);
  const a = motion.from - motion.to;
  const b = motion.velocity + motion.omega * a;
  const decay = Math.exp(-motion.omega * t);
  return {
    position: motion.to + (a + b * t) * decay,
    velocity: (b - motion.omega * (a + b * t)) * decay,
  };
}

function settled(motion: Motion, now: number) {
  const { position, velocity } = motionAt(motion, now);
  return Math.abs(position - motion.to) < 0.05 && Math.abs(velocity) < 2;
}

function label(index: number) {
  return String(index).padStart(2, '0');
}

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function drawRows(
  ctx: CanvasRenderingContext2D,
  area: Rect,
  position: number,
  color: string,
) {
  const cx = area.x + area.width / 2;
  const cy = area.y + area.height / 2;
  const reach = (RADIUS * Math.PI) / 2;
  const first = Math.max(0, Math.floor((position - reach) / ROW));
  const last = Math.min(COUNT - 1, Math.ceil((position + reach) / ROW));
  ctx.fillStyle = color;
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = first; i <= last; i += 1) {
    const angle = (i * ROW - position) / RADIUS;
    if (Math.abs(angle) >= Math.PI / 2) {
      continue;
    }
    const squash = Math.cos(angle);
    ctx.save();
    ctx.globalAlpha = 0.2 + 0.8 * squash;
    ctx.translate(cx, cy + RADIUS * Math.sin(angle));
    ctx.scale(1, squash);
    ctx.fillText(label(i), 0, 0);
    ctx.restore();
  }
}

// 항목을 원통에 붙인 것처럼 그린다. 가운데 띠 안쪽은 진하게, 바깥은 흐리게 칠한다.
const view = defineView<
  {
    ctx: CanvasRenderingContext2D;
    size: ViewContext;
    pointer: ActivePointer | null;
  },
  WheelPickerData
>({
  setup(context) {
    return { ctx: contextOf(context), size: context, pointer: null };
  },
  frame(state, { now, frames, data }) {
    const { ctx, size } = state;
    // 그룹 프레임이 없는 그리기 프레임도 있으므로, 마지막으로 받은 pointer를 기억해 둔다.
    if (frames.wheel) {
      state.pointer = frames.wheel.pointer;
    }
    if (!data) {
      return false;
    }
    const { area } = data;
    const { pointer } = state;
    const position = pointer
      ? rubber(data.base - pointer.offset.y)
      : motionAt(data.motion, now).position;
    const band = {
      x: area.x + 12,
      y: area.y + area.height / 2 - ROW / 2,
      width: area.width - 24,
      height: ROW,
    };
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.fillStyle = alpha(palette.ink, 0.06);
    ctx.beginPath();
    ctx.roundRect(band.x, band.y, band.width, band.height, 10);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.width, area.height);
    ctx.rect(band.x, band.y, band.width, band.height);
    ctx.clip('evenodd');
    drawRows(ctx, area, position, palette.muted);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(band.x, band.y, band.width, band.height);
    ctx.clip();
    drawRows(ctx, area, position, palette.ink);
    ctx.restore();
    ctx.fillStyle = palette.ink;
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('시', area.x + area.width / 2 + 26, area.y + area.height / 2);
    return Boolean(pointer) || !settled(data.motion, now);
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { COUNT, RADIUS, ROW, indexAt, label, motionAt, rubber, unrubber, view };
export type { Motion, WheelPickerData };
