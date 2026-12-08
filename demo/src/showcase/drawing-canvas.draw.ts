import { defineView } from 'fullrate';

import { palette } from '../palette';

import type { FullrateEvent, Point, ViewContext } from 'fullrate';

interface DrawingData {
  color: string;
  // 지우기를 누를 때마다 1씩 오른다. 마지막 값만 전해지므로, 지운 횟수로 지우기 요청을 알린다.
  clears: number;
}

interface StrokePoint {
  x: number;
  y: number;
  width: number;
}

interface Stroke {
  color: string;
  points: StrokePoint[];
}

interface DrawingState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  strokes: Stroke[];
  current: Stroke | null;
  // 누른 순간 캔버스의 뷰포트 위치. 이벤트의 point는 뷰포트 기준이라 이 값을 빼서 캔버스 좌표로 바꾼다.
  origin: Point;
  lastAt: number;
  speed: number;
  clears: number;
}

const MIN_WIDTH = 1.5;
const MAX_WIDTH = 9;
// 이 속도(CSS 픽셀/ms)에 이르면 가장 가늘게 그린다.
const FAST_SPEED = 1.6;
// 속도를 시간 기준으로 다듬는다. 샘플 간격이 드라이버와 기기마다 달라도 같은 굵기 변화를 내기 위해서다.
const SPEED_SMOOTHING_MS = 40;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return ctx;
}

function mid(a: StrokePoint, b: StrokePoint): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function widthOf(speed: number) {
  const ratio = Math.min(1, speed / FAST_SPEED);
  return MAX_WIDTH - (MAX_WIDTH - MIN_WIDTH) * ratio;
}

// 샘플을 꼭짓점 삼아 이웃 샘플의 중점끼리 이어, 꺾인 선 대신 매끄러운 곡선을 그린다.
function drawSegment(ctx: CanvasRenderingContext2D, stroke: Stroke, i: number) {
  const { points } = stroke;
  const control = points[i - 1];
  const point = points[i];
  const before = points[i - 2];
  if (!control || !point) {
    return;
  }
  const start = before ? mid(before, control) : control;
  const end = mid(control, point);
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = point.width;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.quadraticCurveTo(control.x, control.y, end.x, end.y);
  ctx.stroke();
}

// 곡선은 마지막 샘플 바로 앞 중점에서 멈추므로, 손을 떼면 남은 반 토막을 직선으로 잇는다.
function drawTail(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const { points } = stroke;
  const last = points.at(-1);
  const before = points.at(-2);
  if (!last) {
    return;
  }
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = last.width;
  if (!before) {
    ctx.beginPath();
    ctx.arc(last.x, last.y, last.width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const start = mid(before, last);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

function redraw(state: DrawingState) {
  const { ctx, size } = state;
  ctx.clearRect(0, 0, size.width, size.height);
  for (const stroke of state.strokes) {
    for (let i = 1; i < stroke.points.length; i += 1) {
      drawSegment(ctx, stroke, i);
    }
    if (stroke !== state.current) {
      drawTail(ctx, stroke);
    }
  }
}

function press(state: DrawingState, event: FullrateEvent, color: string) {
  if (event.kind !== 'pressed') {
    return;
  }
  state.origin = { x: event.rect.x, y: event.rect.y };
  state.lastAt = event.at;
  state.speed = 0;
  state.current = {
    color,
    points: [
      {
        x: event.point.x - state.origin.x,
        y: event.point.y - state.origin.y,
        width: MAX_WIDTH,
      },
    ],
  };
  state.strokes.push(state.current);
}

function move(state: DrawingState, event: FullrateEvent) {
  const stroke = state.current;
  const last = stroke?.points.at(-1);
  if (!stroke || !last) {
    return;
  }
  const x = event.point.x - state.origin.x;
  const y = event.point.y - state.origin.y;
  const dt = event.at - state.lastAt;
  if (dt > 0) {
    const instant = Math.hypot(x - last.x, y - last.y) / dt;
    const blend = 1 - Math.exp(-dt / SPEED_SMOOTHING_MS);
    state.speed += (instant - state.speed) * blend;
    state.lastAt = event.at;
  }
  stroke.points.push({ x, y, width: widthOf(state.speed) });
  drawSegment(state.ctx, stroke, stroke.points.length - 1);
}

function finish(state: DrawingState) {
  if (state.current) {
    drawTail(state.ctx, state.current);
  }
  state.current = null;
}

// 획을 상태에 모아 두고, 새 샘플이 오면 그 구간만 덧그린다. 캔버스 크기가 바뀌면 모은 획으로 다시 그린다.
const view = defineView<DrawingState, DrawingData>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      strokes: [],
      current: null,
      origin: { x: 0, y: 0 },
      lastAt: 0,
      speed: 0,
      clears: 0,
    };
  },
  frame(state, { frames, data }) {
    if (data && data.clears !== state.clears) {
      state.clears = data.clears;
      state.strokes = [];
      state.current = null;
      redraw(state);
    }
    for (const event of frames.pad?.events ?? []) {
      if (event.kind === 'pressed') {
        press(state, event, data?.color ?? palette.ink);
      } else if (event.kind === 'moved') {
        move(state, event);
      } else {
        finish(state);
      }
    }
    return false;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
    redraw(state);
  },
});

export { view };
export type { DrawingData };
