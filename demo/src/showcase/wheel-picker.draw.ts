import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { FullrateEvent, Rect, ViewContext } from 'fullrate';

// 손을 뗀 뒤의 움직임이다. 시각만 넣으면 위치를 구할 수 있는 식(임계 감쇠 스프링)으로 둔다.
// 움직이는 도중에 누르면, 누른 시각의 위치를 이 식으로 구해 그 자리에서 손가락을 이어 받는다.
interface Motion {
  from: number;
  to: number;
  velocity: number;
  start: number;
  omega: number;
}

// 키보드로 옮긴 칸 수의 합과 마지막으로 누른 시각이다. 그리기 모듈은 지난번과 달라진 만큼만 옮긴다.
interface WheelPickerData {
  steps: number;
  at: number;
}

interface WheelState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  motion: Motion;
  // 누른 순간의 스크롤 위치(고무줄 보정 전)
  base: number;
  // 누를 때 휠이 돌고 있었는지
  moving: boolean;
  steps: number;
  // 메인 스레드에 마지막으로 알린 항목
  shown: number;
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
// 탭 한 번에 항목으로 가는 스프링의 세기
const SNAP = 18;
// 빠르게 던졌을 때 감속하는 세기. 작을수록 멀리 간다.
const GLIDE = 3.5;
// 이 속도(초당 CSS 픽셀)부터 GLIDE를 다 쓴다.
const FAST = 1600;
// 끝을 넘은 자리에서 끝 항목으로 돌아올 때 쓰는 스프링 세기. SNAP보다 단단해 빨리 제자리를 잡는다.
const EDGE = 24;
// 끝 너머로 튕겼을 때 끝을 지나치는 최대 거리(CSS 픽셀)
const BOUNCE = 30;
// 누를 때 휠이 이보다 빠르게 돌고 있었으면, 그 탭은 항목 선택이 아니라 멈춤으로 본다.
const MOVING = 40;
const INITIAL = 9;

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

function select(state: WheelState, index: number) {
  if (index !== state.shown) {
    state.shown = index;
    state.size.emit(index);
  }
}

function settle(
  state: WheelState,
  from: number,
  velocity: number,
  target: number,
  omega: number,
  at: number,
) {
  state.motion = { from, to: target * ROW, velocity, start: at, omega };
  select(state, target);
}

function press(state: WheelState, at: number) {
  const current = motionAt(state.motion, at);
  state.moving = Math.abs(current.velocity) > MOVING;
  state.base = unrubber(current.position);
  state.motion = {
    ...state.motion,
    from: current.position,
    to: current.position,
    velocity: 0,
    start: at,
  };
}

// 휠은 원통이라 화면의 높이와 원통 위의 거리가 다르다. 탭한 높이를 원통 위의 거리로 되돌린다.
function tappedIndex(position: number, y: number, box: Rect) {
  const ratio = (y - (box.y + box.height / 2)) / RADIUS;
  return indexAt(
    position + RADIUS * Math.asin(Math.max(-1, Math.min(1, ratio))),
  );
}

function release(
  state: WheelState,
  event: Extract<FullrateEvent, { kind: 'released' | 'cancelled' }>,
) {
  const position = rubber(state.base - event.offset.y);
  if (event.kind === 'released' && event.tap) {
    const target = state.moving
      ? indexAt(position)
      : tappedIndex(position, event.point.y, event.rect);
    settle(state, position, 0, target, SNAP, event.at);
    return;
  }
  const velocity = -event.velocity.y;
  // 끝을 넘은 채 손을 떼면 바깥으로 향하던 속도는 버리고, 끝 항목으로 단단한 스프링으로 돌아온다.
  if (position < 0 || position > MAX) {
    const inward = position < 0 ? Math.max(0, velocity) : Math.min(0, velocity);
    settle(
      state,
      position,
      inward,
      position < 0 ? 0 : COUNT - 1,
      EDGE,
      event.at,
    );
    return;
  }
  const omega = SNAP - (SNAP - GLIDE) * Math.min(1, Math.abs(velocity) / FAST);
  // 임계 감쇠 스프링은 velocity / omega만큼 앞에서 멈추면 감속만 하고 되돌지 않는다.
  // 그 자리에서 가장 가까운 항목을 고르면, 감속하다가 그 항목에 맞춰 서는 움직임이 된다.
  const projected = position + velocity / omega;
  if (projected < 0 || projected > MAX) {
    // 끝 너머로 튕기면 끝 항목을 목표로 단단한 스프링을 쓴다. 속도에 상한을 둬,
    // 끝을 BOUNCE만큼만 지나쳤다가 바로 제자리를 잡게 한다.
    const target = projected < 0 ? 0 : COUNT - 1;
    const distance = Math.abs(target * ROW - position);
    const limit = EDGE * distance + EDGE * Math.E * BOUNCE;
    const capped = Math.max(-limit, Math.min(limit, velocity));
    settle(state, position, capped, target, EDGE, event.at);
    return;
  }
  settle(state, position, velocity, indexAt(projected), omega, event.at);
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
// 끌기와 손을 뗀 뒤의 움직임도 여기서 정하고, 고른 항목은 emit()으로 메인 스레드에 알린다.
const view = defineView<WheelState, WheelPickerData>({
  setup(context) {
    const start = INITIAL * ROW;
    return {
      ctx: contextOf(context),
      size: context,
      motion: { from: start, to: start, velocity: 0, start: 0, omega: SNAP },
      base: start,
      moving: false,
      steps: 0,
      shown: INITIAL,
    };
  },
  frame(state, { now, frames, layout, data }) {
    const { ctx, size } = state;
    const area = layout.wheel?.[0];
    const pointer = frames.wheel?.pointer ?? null;
    for (const event of frames.wheel?.events ?? []) {
      if (event.kind === 'pressed') {
        press(state, event.at);
      }
      if (event.kind === 'released' || event.kind === 'cancelled') {
        release(state, event);
      }
    }
    if (data && data.steps !== state.steps) {
      const current = motionAt(state.motion, data.at);
      const target = indexAt(
        state.motion.to + (data.steps - state.steps) * ROW,
      );
      state.steps = data.steps;
      settle(state, current.position, current.velocity, target, SNAP, data.at);
    }
    if (pointer) {
      select(state, indexAt(rubber(state.base - pointer.offset.y)));
    }
    if (!area) {
      return false;
    }
    const position = pointer
      ? rubber(state.base - pointer.offset.y)
      : motionAt(state.motion, now).position;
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
    return Boolean(pointer) || !settled(state.motion, now);
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { COUNT, INITIAL, label, view };
export type { WheelPickerData };
