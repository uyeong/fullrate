import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { Point, Rect, ViewContext } from 'fullrate';

interface SliderData {
  value: number;
}

interface SliderState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  display: number | null;
  velocity: number;
  base: number;
  width: number;
  offset: number;
  held: boolean;
  // 트랙을 눌러 값이 건너뛸 때 손잡이가 순간이동하지 않도록, 눌렀을 때의 차이를 남겨 두었다가 줄여 간다.
  nudge: number;
  lift: number;
  lastAt: number;
}

const MIN = 0;
const MAX = 100;
// 손잡이 반지름만큼 트랙 양 끝을 비워, 0과 100에서도 손잡이가 트랙 안에 들어오게 한다.
const INSET = 22;
const RADIUS = 16;
const GROOVE = 8;
const STIFFNESS = 380;
const DAMPING = 28;
// 끝을 넘어 끌 때 손잡이가 따라가는 최대 거리(값 단위)다.
const STRETCH = 9;

function clamp(value: number) {
  return Math.min(MAX, Math.max(MIN, value));
}

function span(width: number) {
  return Math.max(1, width - INSET * 2);
}

function positionOf(value: number, track: Rect) {
  return track.x + INSET + ((value - MIN) / (MAX - MIN)) * span(track.width);
}

// 손잡이를 누르면 값을 그대로 두고, 트랙의 다른 곳을 누르면 그 자리로 옮긴다.
function pressBase(value: number, rect: Rect, point: Point) {
  if (Math.abs(point.x - positionOf(value, rect)) <= INSET) {
    return value;
  }
  const ratio = (point.x - rect.x - INSET) / span(rect.width);
  return clamp(MIN + ratio * (MAX - MIN));
}

function dragValue(base: number, offset: number, width: number) {
  return base + (offset / span(width)) * (MAX - MIN);
}

// 끝을 넘은 거리는 절반만 따라가기 시작해, 멀리 끌수록 STRETCH에 다가가기만 한다.
function stretch(raw: number) {
  const over = raw < MIN ? raw - MIN : raw > MAX ? raw - MAX : 0;
  const pulled = STRETCH * (1 - 1 / (1 + (Math.abs(over) * 0.5) / STRETCH));
  return clamp(raw) + Math.sign(over) * pulled;
}

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function drawTrack(ctx: CanvasRenderingContext2D, track: Rect, x: number) {
  const y = track.y + track.height / 2;
  const left = Math.min(positionOf(MIN, track), x);
  const right = Math.max(positionOf(MAX, track), x);
  ctx.fillStyle = palette.line;
  ctx.beginPath();
  ctx.roundRect(
    left - GROOVE / 2,
    y - GROOVE / 2,
    right - left + GROOVE,
    GROOVE,
    GROOVE,
  );
  ctx.fill();
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.roundRect(
    left - GROOVE / 2,
    y - GROOVE / 2,
    Math.max(0, x - left) + GROOVE,
    GROOVE,
    GROOVE,
  );
  ctx.fill();
}

// 손잡이는 불투명한 흰 원이다. 누르는 동안 조금 커지고, 둘레에 옅은 강조색 고리가 퍼진다.
function drawHandle(
  ctx: CanvasRenderingContext2D,
  track: Rect,
  x: number,
  lift: number,
) {
  const y = track.y + track.height / 2;
  const radius = RADIUS * (1 + lift * 0.12);
  ctx.fillStyle = alpha(palette.accent, 0.2 * lift);
  ctx.beginPath();
  ctx.arc(x, y, radius + 8 * lift, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.shadowColor = alpha('#000000', 0.4 + lift * 0.1);
  ctx.shadowBlur = 8 + lift * 6;
  ctx.shadowOffsetY = 2 + lift * 2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1;
  ctx.strokeStyle = alpha('#000000', 0.2);
  ctx.beginPath();
  ctx.arc(x, y, radius - 0.5, 0, Math.PI * 2);
  ctx.stroke();
}

// 누르는 동안 손잡이는 손가락을 따라가고, 끝을 넘으면 고무줄처럼 덜 따라간다.
// 손을 떼거나 키보드로 값을 바꾸면 정한 값으로 스프링처럼 간다.
const view = defineView<SliderState, SliderData>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      display: null,
      velocity: 0,
      base: 0,
      width: 1,
      offset: 0,
      held: false,
      nudge: 0,
      lift: 0,
      lastAt: 0,
    };
  },
  frame(state, { now, frames, layout, data }) {
    const track = layout.slider?.[0];
    if (!data || !track) {
      return false;
    }
    const { ctx, size } = state;
    const frame = frames.slider;
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    state.display ??= data.value;
    for (const event of frame?.events ?? []) {
      if (event.kind === 'pressed') {
        state.base = pressBase(data.value, event.rect, event.point);
        state.width = event.rect.width;
        state.nudge = state.display - state.base;
        state.offset = 0;
        state.held = true;
      } else if (event.kind === 'released' || event.kind === 'cancelled') {
        state.held = false;
        state.velocity =
          (event.velocity.x / span(event.rect.width)) * (MAX - MIN);
      }
    }
    // 그리기 쪽 애니메이션으로 부른 프레임에는 그룹 프레임이 없을 수 있어, 마지막 offset을 이어 쓴다.
    state.offset = frame?.pointer?.offset.x ?? state.offset;
    if (state.held) {
      state.nudge *= Math.exp(-dt / 0.06);
      state.display =
        stretch(dragValue(state.base, state.offset, state.width)) + state.nudge;
    } else {
      state.velocity +=
        ((data.value - state.display) * STIFFNESS - state.velocity * DAMPING) *
        dt;
      state.display += state.velocity * dt;
    }
    state.lift +=
      ((state.held ? 1 : 0) - state.lift) * (1 - Math.exp(-dt / 0.07));
    const x = positionOf(state.display, track);
    ctx.clearRect(0, 0, size.width, size.height);
    drawTrack(ctx, track, x);
    drawHandle(ctx, track, x, state.lift);
    const settled =
      !state.held &&
      Math.abs(data.value - state.display) < 0.01 &&
      Math.abs(state.velocity) < 0.05 &&
      state.lift < 0.01;
    if (settled) {
      state.display = data.value;
      state.lift = 0;
    }
    return !settled;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { clamp, dragValue, pressBase, view };
export type { SliderData };
