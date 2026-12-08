import { defineView } from 'fullrate';

import { palette } from '../palette';

import type { FullrateEvent, Pinch, Point, ViewContext } from 'fullrate';

type Bitmap = HTMLCanvasElement | OffscreenCanvas;

interface Camera {
  x: number;
  y: number;
  scale: number;
}

interface ZoomAnimation {
  from: Camera;
  to: Camera;
  start: number;
}

// 트랙패드의 핀치는 포인터 입력이 아니라 ctrl을 누른 wheel 이벤트라서, 메인 스레드가 받아 보낸다.
interface WheelZoom {
  seq: number;
  center: Point;
  factor: number;
}

interface ImageViewerData {
  wheel: WheelZoom | null;
}

interface ViewerState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  picture: Bitmap;
  // 무대가 그림보다 크면 그림을 키워서라도 무대를 덮는다.
  base: number;
  camera: Camera;
  pinch: { id: number; picture: Point; from: number; center: Point } | null;
  // 핀치한 누르기는 손을 떼도 탭으로 보지 않는다.
  pinched: boolean;
  wheelSeq: number;
  velocity: Point;
  grab: Point;
  lastTap: { at: number; point: Point } | null;
  animation: ZoomAnimation | null;
  lastAt: number;
}

const PICTURE_WIDTH = 1600;
const PICTURE_HEIGHT = 1000;
// 2배로 확대해도 흐려지지 않게, 그림을 한 번만 두 배 해상도로 그려 둔다.
const PICTURE_DENSITY = 2;
const COVER = 1.25;
const FRICTION = 3;
const STIFFNESS = 170;
const DAMPING = 2 * Math.sqrt(STIFFNESS);
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_SLOP = 40;
const ZOOM_MS = 340;
const MAP_WIDTH = 132;
const MAX_ZOOM = 4;
// 핀치로 범위를 넘을 때 늘어나는 정도다. 손을 떼면 범위 안으로 돌아온다.
const PINCH_SLACK = 0.25;

function random(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

function createBitmap(width: number, height: number): Bitmap {
  // iOS 16.0~16.3은 메인 스레드에서 그리고, 그곳에는 OffscreenCanvas가 없다.
  if (typeof OffscreenCanvas === 'function') {
    return new OffscreenCanvas(width, height);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function ridge(
  ctx: CanvasRenderingContext2D,
  next: () => number,
  baseY: number,
  height: number,
  color: string,
) {
  const phase = [next() * 6, next() * 6, next() * 6];
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, PICTURE_HEIGHT);
  for (let x = 0; x <= PICTURE_WIDTH; x += 8) {
    const y =
      baseY -
      height *
        (0.5 * Math.sin(x / 210 + phase[0]) +
          0.3 * Math.sin(x / 83 + phase[1]) +
          0.2 * Math.abs(Math.sin(x / 37 + phase[2])));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(PICTURE_WIDTH, PICTURE_HEIGHT);
  ctx.closePath();
  ctx.fill();
}

function pine(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
) {
  ctx.fillStyle = '#08120f';
  ctx.fillRect(
    x - height * 0.03,
    y - height * 0.2,
    height * 0.06,
    height * 0.2,
  );
  for (let i = 0; i < 3; i += 1) {
    const top = y - height * (0.45 + i * 0.25);
    const half = height * (0.32 - i * 0.07);
    ctx.beginPath();
    ctx.moveTo(x, top - height * 0.3);
    ctx.lineTo(x - half, top + height * 0.18);
    ctx.lineTo(x + half, top + height * 0.18);
    ctx.closePath();
    ctx.fill();
  }
}

function paintPicture(): Bitmap {
  const bitmap = createBitmap(
    PICTURE_WIDTH * PICTURE_DENSITY,
    PICTURE_HEIGHT * PICTURE_DENSITY,
  );
  const ctx = bitmap.getContext('2d') as CanvasRenderingContext2D;
  const next = random(20261208);
  const horizon = 700;
  ctx.scale(PICTURE_DENSITY, PICTURE_DENSITY);
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#0f1f24');
  sky.addColorStop(0.55, '#1f4a4a');
  sky.addColorStop(0.85, '#7a8f68');
  sky.addColorStop(1, '#d9c98f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, PICTURE_WIDTH, horizon);
  for (let i = 0; i < 260; i += 1) {
    const y = next() * next() * 420;
    ctx.globalAlpha = 0.25 + 0.75 * (1 - y / 420) * next();
    ctx.fillStyle = '#f2f0e0';
    ctx.beginPath();
    ctx.arc(next() * PICTURE_WIDTH, y, 0.6 + next() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const glow = ctx.createRadialGradient(1080, 560, 20, 1080, 560, 360);
  glow.addColorStop(0, 'rgb(236 226 170 / 0.8)');
  glow.addColorStop(1, 'rgb(200 210 150 / 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, PICTURE_WIDTH, horizon);
  ctx.fillStyle = '#f3ecc8';
  ctx.beginPath();
  ctx.arc(1080, 560, 62, 0, Math.PI * 2);
  ctx.fill();
  ridge(ctx, next, 520, 150, '#4f6f66');
  ridge(ctx, next, 600, 130, '#3a5650');
  ridge(ctx, next, 660, 110, '#283f3c');
  ridge(ctx, next, 720, 70, '#18292a');
  const lake = ctx.createLinearGradient(0, horizon, 0, PICTURE_HEIGHT);
  lake.addColorStop(0, '#a8a878');
  lake.addColorStop(0.25, '#2a4644');
  lake.addColorStop(1, '#0b1617');
  ctx.fillStyle = lake;
  ctx.fillRect(0, horizon + 30, PICTURE_WIDTH, PICTURE_HEIGHT - horizon);
  ctx.fillStyle = 'rgb(240 230 180 / 0.5)';
  for (let i = 0; i < 46; i += 1) {
    const y = horizon + 40 + i * 5.5;
    const width = (160 - i * 2.6) * (0.5 + next());
    ctx.fillRect(1080 - width / 2 + (next() - 0.5) * 30, y, width, 1.6);
  }
  ctx.strokeStyle = 'rgb(255 255 255 / 0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 90; i += 1) {
    const x = next() * PICTURE_WIDTH;
    const y = horizon + 50 + next() * (PICTURE_HEIGHT - horizon - 50);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 12 + next() * 40, y);
    ctx.stroke();
  }
  for (let i = 0; i < 34; i += 1) {
    const left = i < 22;
    const x = left ? next() * 560 : 1180 + next() * 420;
    pine(ctx, x, horizon + 36 + next() * 20, 50 + next() * 110);
  }
  ctx.fillStyle = '#0e1a18';
  ctx.fillRect(612, 704, 72, 44);
  ctx.beginPath();
  ctx.moveTo(600, 706);
  ctx.lineTo(648, 672);
  ctx.lineTo(696, 706);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e8c46a';
  ctx.fillRect(626, 718, 14, 12);
  ctx.fillRect(656, 718, 14, 12);
  ctx.fillStyle = 'rgb(232 196 106 / 0.35)';
  ctx.fillRect(624, 760, 50, 3);
  return bitmap;
}

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

function baseScale({ width, height }: ViewContext) {
  return Math.max(
    1,
    (width * COVER) / PICTURE_WIDTH,
    (height * COVER) / PICTURE_HEIGHT,
  );
}

function bounds(viewport: number, picture: number) {
  if (picture <= viewport) {
    const center = (viewport - picture) / 2;
    return { min: center, max: center };
  }
  return { min: viewport - picture, max: 0 };
}

function boundsOf(state: ViewerState, scale: number) {
  return {
    x: bounds(state.size.width, PICTURE_WIDTH * scale),
    y: bounds(state.size.height, PICTURE_HEIGHT * scale),
  };
}

function clamp(value: number, { min, max }: { min: number; max: number }) {
  return Math.min(max, Math.max(min, value));
}

function rubber(
  value: number,
  { min, max }: { min: number; max: number },
  viewport: number,
) {
  const band = (over: number) =>
    (1 - 1 / ((over * 0.55) / viewport + 1)) * viewport;
  if (value < min) {
    return min - band(min - value);
  }
  if (value > max) {
    return max + band(value - max);
  }
  return value;
}

function glide(
  position: number,
  velocity: number,
  range: { min: number; max: number },
  dt: number,
) {
  const edge = clamp(position, range);
  if (edge !== position) {
    const accel = -STIFFNESS * (position - edge) - DAMPING * velocity;
    const nextVelocity = velocity + accel * dt;
    return { position: position + nextVelocity * dt, velocity: nextVelocity };
  }
  const nextVelocity = velocity * Math.exp(-FRICTION * dt);
  return { position: position + nextVelocity * dt, velocity: nextVelocity };
}

function settledAxis(
  position: number,
  velocity: number,
  range: { min: number; max: number },
) {
  const edge = clamp(position, range);
  return Math.abs(position - edge) < 0.3 && Math.abs(velocity) < 8;
}

function scaleRange(state: ViewerState) {
  return { min: state.base, max: state.base * MAX_ZOOM };
}

// focus 자리의 그림 좌표가 scale로 바꾼 뒤에도 같은 자리에 오는 카메라다. 범위는 넘을 수 있다.
function cameraAt(picture: Point, focus: Point, scale: number) {
  return {
    x: focus.x - picture.x * scale,
    y: focus.y - picture.y * scale,
    scale,
  };
}

function pictureAt(camera: Camera, point: Point) {
  return {
    x: (point.x - camera.x) / camera.scale,
    y: (point.y - camera.y) / camera.scale,
  };
}

function zoomTo(state: ViewerState, focus: Point, scale: number, now: number) {
  const { camera } = state;
  const target = clamp(scale, scaleRange(state));
  const next = cameraAt(pictureAt(camera, focus), focus, target);
  const range = boundsOf(state, target);
  state.velocity = { x: 0, y: 0 };
  state.animation = {
    from: { ...camera },
    to: { x: clamp(next.x, range.x), y: clamp(next.y, range.y), scale: target },
    start: now,
  };
}

function zoomAt(state: ViewerState, point: Point, now: number) {
  const zoomed = state.camera.scale > state.base * 1.01;
  zoomTo(state, point, zoomed ? state.base : state.base * 2, now);
}

// 두 포인터의 가운데가 처음 잡은 그림 자리를 계속 가리키게 하고, 벌린 만큼 키운다.
function followPinch(state: ViewerState, pinch: Pinch) {
  if (state.pinch?.id !== pinch.id) {
    state.pinch = {
      id: pinch.id,
      picture: pictureAt(state.camera, pinch.origin),
      from: state.camera.scale,
      center: pinch.center,
    };
    state.animation = null;
    state.velocity = { x: 0, y: 0 };
    state.pinched = true;
    state.lastTap = null;
  }
  const { min, max } = scaleRange(state);
  const scale = clamp(state.pinch.from * pinch.scale, {
    min: min * (1 - PINCH_SLACK),
    max: max * (1 + PINCH_SLACK),
  });
  state.pinch.center = pinch.center;
  state.camera = cameraAt(state.pinch.picture, pinch.center, scale);
}

function applyWheel(state: ViewerState, wheel: WheelZoom) {
  state.wheelSeq = wheel.seq;
  state.animation = null;
  state.velocity = { x: 0, y: 0 };
  const scale = clamp(state.camera.scale * wheel.factor, scaleRange(state));
  const next = cameraAt(
    pictureAt(state.camera, wheel.center),
    wheel.center,
    scale,
  );
  const range = boundsOf(state, scale);
  state.camera = {
    x: clamp(next.x, range.x),
    y: clamp(next.y, range.y),
    scale,
  };
}

function handle(state: ViewerState, event: FullrateEvent) {
  if (event.kind === 'pressed') {
    state.pinched = false;
    state.animation = null;
    state.velocity = { x: 0, y: 0 };
    state.grab = { x: state.camera.x, y: state.camera.y };
    return;
  }
  if (event.kind === 'cancelled') {
    state.velocity = { ...event.velocity };
    return;
  }
  if (event.kind !== 'released') {
    return;
  }
  state.velocity = { ...event.velocity };
  if (!event.tap || state.pinched) {
    state.lastTap = null;
    return;
  }
  const point = {
    x: event.point.x - event.rect.x,
    y: event.point.y - event.rect.y,
  };
  const last = state.lastTap;
  const isDouble =
    last &&
    event.at - last.at < DOUBLE_TAP_MS &&
    Math.hypot(point.x - last.point.x, point.y - last.point.y) <
      DOUBLE_TAP_SLOP;
  if (isDouble) {
    state.lastTap = null;
    zoomAt(state, point, event.at);
    return;
  }
  state.lastTap = { at: event.at, point };
}

function animate(state: ViewerState, animation: ZoomAnimation, now: number) {
  const t = Math.min(1, Math.max(0, (now - animation.start) / ZOOM_MS));
  const eased = 1 - (1 - t) ** 3;
  const { from, to } = animation;
  state.camera = {
    x: from.x + (to.x - from.x) * eased,
    y: from.y + (to.y - from.y) * eased,
    scale: from.scale + (to.scale - from.scale) * eased,
  };
  if (t === 1) {
    state.animation = null;
  }
}

function drawMap(state: ViewerState) {
  const { ctx, size, camera, picture } = state;
  const width = MAP_WIDTH;
  const height = (MAP_WIDTH * PICTURE_HEIGHT) / PICTURE_WIDTH;
  const left = size.width - width - 16;
  const top = size.height - height - 16;
  const ratio = width / (PICTURE_WIDTH * camera.scale);
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = 'rgb(0 0 0 / 0.55)';
  ctx.beginPath();
  ctx.roundRect(left - 4, top - 4, width + 8, height + 8, 8);
  ctx.fill();
  ctx.drawImage(picture, left, top, width, height);
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(
    left - camera.x * ratio,
    top - camera.y * ratio,
    size.width * ratio,
    size.height * ratio,
  );
  ctx.restore();
}

function drawBadge(state: ViewerState) {
  const { ctx, size, camera } = state;
  const label = `${(camera.scale / state.base).toFixed(1)}x`;
  ctx.font = '600 13px system-ui, sans-serif';
  const width = ctx.measureText(label).width + 20;
  ctx.fillStyle = 'rgb(0 0 0 / 0.6)';
  ctx.beginPath();
  ctx.roundRect(size.width - width - 16, 16, width, 28, 999);
  ctx.fill();
  ctx.fillStyle = palette.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size.width - width / 2 - 16, 30);
}

function render(state: ViewerState) {
  const { ctx, size, camera, picture } = state;
  ctx.fillStyle = palette.deep;
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(
    picture,
    camera.x,
    camera.y,
    PICTURE_WIDTH * camera.scale,
    PICTURE_HEIGHT * camera.scale,
  );
  drawMap(state);
  drawBadge(state);
}

const view = defineView<ViewerState, ImageViewerData>({
  setup(context) {
    const base = baseScale(context);
    return {
      ctx: contextOf(context),
      size: context,
      picture: paintPicture(),
      base,
      camera: {
        x: (context.width - PICTURE_WIDTH * base) / 2,
        y: (context.height - PICTURE_HEIGHT * base) / 2,
        scale: base,
      },
      velocity: { x: 0, y: 0 },
      grab: { x: 0, y: 0 },
      pinch: null,
      pinched: false,
      wheelSeq: 0,
      lastTap: null,
      animation: null,
      lastAt: 0,
    };
  },
  frame(state, { now, frames, data }) {
    const frame = frames.photo;
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    for (const event of frame?.events ?? []) {
      handle(state, event);
    }
    const pointer = frame?.pointer ?? null;
    if (data?.wheel && data.wheel.seq !== state.wheelSeq) {
      applyWheel(state, data.wheel);
    }
    if (frame?.pinch) {
      followPinch(state, frame.pinch);
      render(state);
      return true;
    }
    if (state.pinch) {
      // 핀치를 끝내면 배율을 범위 안으로 되돌리고, 남은 손가락으로 이어 끌 수 있게 기준점을 다시 잡는다.
      zoomTo(state, state.pinch.center, state.camera.scale, now);
      state.pinch = null;
      if (pointer && state.animation) {
        state.camera = { ...state.animation.to };
        state.animation = null;
        state.grab = {
          x: state.camera.x - pointer.offset.x,
          y: state.camera.y - pointer.offset.y,
        };
      }
    }
    const range = boundsOf(state, state.camera.scale);
    let moving = false;
    if (pointer) {
      state.camera.x = rubber(
        state.grab.x + pointer.offset.x,
        range.x,
        state.size.width,
      );
      state.camera.y = rubber(
        state.grab.y + pointer.offset.y,
        range.y,
        state.size.height,
      );
      moving = true;
    } else if (state.animation) {
      animate(state, state.animation, now);
      moving = true;
    } else {
      const x = glide(state.camera.x, state.velocity.x, range.x, dt);
      const y = glide(state.camera.y, state.velocity.y, range.y, dt);
      state.camera.x = x.position;
      state.camera.y = y.position;
      state.velocity = { x: x.velocity, y: y.velocity };
      const settledX = settledAxis(x.position, x.velocity, range.x);
      const settledY = settledAxis(y.position, y.velocity, range.y);
      if (settledX && settledY) {
        state.camera.x = clamp(state.camera.x, range.x);
        state.camera.y = clamp(state.camera.y, range.y);
        state.velocity = { x: 0, y: 0 };
      }
      moving = !settledX || !settledY;
    }
    render(state);
    return moving;
  },
  resize(state, context) {
    const base = baseScale(context);
    const scale = (state.camera.scale / state.base) * base;
    state.ctx = contextOf(context);
    state.size = context;
    state.base = base;
    state.animation = null;
    const range = boundsOf(state, scale);
    state.camera = {
      x: clamp(state.camera.x, range.x),
      y: clamp(state.camera.y, range.y),
      scale,
    };
  },
});

export { view };
export type { ImageViewerData };
