import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { Rect, ViewContext } from 'fullrate';

type Area = 'square' | 'hue';

interface ColorPickerData {
  // 캔버스 기준 견본 영역
  swatch: Rect;
  h: number;
  s: number;
  v: number;
  hex: string;
  // 그룹마다 지금 누르고 있는지
  active: Record<Area, boolean>;
}

// 메인 스레드가 보낸 값에 layout으로 받은 사각형과 띠의 영역을 더한 것이다.
interface Scene extends ColorPickerData {
  square: Rect;
  hue: Rect;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const AREAS: Area[] = ['square', 'hue'];
const LOUPE_RADIUS = 36;
const LOUPE_LIFT = 78;
const ZOOM = 4;
// 돋보기가 커지고 작아지는 빠르기(1초당 남은 거리를 줄이는 비율)
const LOUPE_RATE = 18;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as Ctx;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function paintSquare(ctx: Ctx, { x, y, width, height }: Rect, h: number) {
  const white = ctx.createLinearGradient(x, 0, x + width, 0);
  const black = ctx.createLinearGradient(0, y, 0, y + height);
  white.addColorStop(0, 'rgba(255, 255, 255, 1)');
  white.addColorStop(1, 'rgba(255, 255, 255, 0)');
  black.addColorStop(0, 'rgba(0, 0, 0, 0)');
  black.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = `hsl(${h}, 100%, 50%)`;
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = white;
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = black;
  ctx.fillRect(x, y, width, height);
}

function paintHue(ctx: Ctx, { x, y, width, height }: Rect) {
  const gradient = ctx.createLinearGradient(x, 0, x + width, 0);
  for (let i = 0; i <= 6; i += 1) {
    gradient.addColorStop(i / 6, `hsl(${i * 60}, 100%, 50%)`);
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);
}

function paintArea(ctx: Ctx, area: Area, data: Scene) {
  if (area === 'square') {
    paintSquare(ctx, data.square, data.h);
    return;
  }
  paintHue(ctx, data.hue);
}

function clipRounded(ctx: Ctx, { x, y, width, height }: Rect, radius: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.clip();
}

function handleOf(area: Area, data: Scene) {
  if (area === 'square') {
    const { x, y, width, height } = data.square;
    return { x: x + data.s * width, y: y + (1 - data.v) * height };
  }
  const { x, y, width, height } = data.hue;
  return { x: x + (data.h / 360) * width, y: y + height / 2 };
}

function drawReticle(ctx: Ctx, data: Scene) {
  const { x, y } = handleOf('square', data);
  ctx.lineWidth = 4;
  ctx.strokeStyle = alpha('#000000', 0.45);
  ctx.beginPath();
  ctx.arc(x, y, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
}

function drawHueThumb(ctx: Ctx, data: Scene) {
  const { x } = handleOf('hue', data);
  const { y, height } = data.hue;
  ctx.beginPath();
  ctx.roundRect(x - 6, y - 4, 12, height + 8, 6);
  ctx.fillStyle = `hsl(${data.h}, 100%, 50%)`;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = alpha('#000000', 0.4);
  ctx.stroke();
}

function drawSwatch(ctx: Ctx, data: Scene) {
  const { x, y, width, height } = data.swatch;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 10);
  ctx.fillStyle = data.hex;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.line;
  ctx.stroke();
}

// 돋보기는 손잡이 위로 띄운다. 손가락에 가리지 않게 하려는 것이다.
// 캔버스 위쪽 끝에 닿으면 손잡이 아래로 내린다.
function drawLoupe(ctx: Ctx, area: Area, data: Scene, scale: number) {
  const handle = handleOf(area, data);
  const radius = LOUPE_RADIUS * scale;
  const above = handle.y - LOUPE_LIFT;
  const cx = handle.x;
  const cy = above - LOUPE_RADIUS < 4 ? handle.y + LOUPE_LIFT : above;
  ctx.save();
  ctx.globalAlpha = Math.min(1, scale * 1.5);
  ctx.shadowColor = alpha('#000000', 0.5);
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = data.hex;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = Math.min(1, scale * 1.5);
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.72, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = palette.deep;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  ctx.translate(cx, cy);
  ctx.scale(ZOOM * scale, ZOOM * scale);
  ctx.translate(-handle.x, -handle.y);
  paintArea(ctx, area, data);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = Math.min(1, scale * 1.5);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.ink;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(cx - 3 * scale, cy - 3 * scale, 6 * scale, 6 * scale);
  ctx.strokeStyle = alpha('#000000', 0.6);
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - 4 * scale, cy - 4 * scale, 8 * scale, 8 * scale);
  ctx.restore();
}

// 사각형, 색상 띠, 견본, 돋보기를 모두 그린다. 고른 값은 메인 스레드가 post()로 보내고,
// 여기서는 돋보기가 나타나고 사라지는 움직임만 시간에 맞춰 계산한다.
const view = defineView<
  {
    ctx: Ctx;
    size: ViewContext;
    loupe: Record<Area, number>;
    lastAt: number;
  },
  ColorPickerData
>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      loupe: { square: 0, hue: 0 },
      lastAt: 0,
    };
  },
  frame(state, { now, layout, data: posted }) {
    const { ctx, size } = state;
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    const square = layout.square?.[0];
    const hue = layout.hue?.[0];
    state.lastAt = now;
    ctx.clearRect(0, 0, size.width, size.height);
    if (!posted || !square || !hue || square.width === 0) {
      return false;
    }
    const data: Scene = { ...posted, square, hue };
    ctx.save();
    clipRounded(ctx, data.square, 14);
    paintSquare(ctx, data.square, data.h);
    ctx.restore();
    ctx.save();
    clipRounded(ctx, data.hue, data.hue.height / 2);
    paintHue(ctx, data.hue);
    ctx.restore();
    drawReticle(ctx, data);
    drawHueThumb(ctx, data);
    drawSwatch(ctx, data);
    let moving = false;
    for (const area of AREAS) {
      const target = data.active[area] ? 1 : 0;
      const current = state.loupe[area];
      const next = target + (current - target) * Math.exp(-LOUPE_RATE * dt);
      state.loupe[area] = Math.abs(next - target) < 0.01 ? target : next;
      moving ||= state.loupe[area] !== target;
      if (state.loupe[area] > 0) {
        drawLoupe(ctx, area, data, state.loupe[area]);
      }
    }
    return moving;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { view };
export type { Area, ColorPickerData };
