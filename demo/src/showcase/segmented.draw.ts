import { defineView } from 'fullrate';

import type { Rect, ViewContext } from 'fullrate';

interface SegmentedData {
  // 무대 기준 막대 영역
  bar: Rect;
  labels: string[];
  selected: number;
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface SegmentedState {
  ctx: Context2D;
  size: ViewContext;
  scene: AnyCanvas | null;
  lensScene: AnyCanvas | null;
  sceneKey: string;
  // 렌즈 가운데의 무대 기준 x
  x: number | null;
  velocity: number;
  lift: number;
  liftVelocity: number;
  stretch: number;
  // 누른 순간 막대의 뷰포트 기준 왼쪽 끝과, 뷰포트 픽셀을 무대 픽셀로 바꾸는 비율
  pressLeft: number;
  pressScale: number;
  lastAt: number;
}

const STIFFNESS = 420;
const DAMPING = 30;
const LIFT_STIFFNESS = 600;
const LIFT_DAMPING = 32;
// 렌즈와 바 가장자리 사이의 틈, 그리고 끝을 넘겨 끌 때 렌즈가 줄어들 수 있는 가장 작은 비율
const LENS_INSET = 4;
const MIN_SQUEEZE = 0.7;
const FONT =
  "600 15px system-ui, -apple-system, 'Apple SD Gothic Neo', sans-serif";

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as Context2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// iOS 16.0~16.3은 OffscreenCanvas가 없어 메인 스레드에서 그린다. 그때는 문서의 캔버스를 쓴다.
function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function paintBackdrop(
  ctx: Context2D,
  { width, height }: ViewContext,
  bar: Rect,
) {
  const cx = bar.x + bar.width / 2;
  const cy = bar.y + bar.height / 2;
  const blobs: [number, number, number, string][] = [
    [cx - bar.width * 0.42, cy - 40, 170, 'rgba(255, 90, 31, 0.55)'],
    [cx + bar.width * 0.05, cy + 30, 150, 'rgba(61, 123, 255, 0.45)'],
    [cx + bar.width * 0.45, cy - 20, 160, 'rgba(24, 185, 138, 0.45)'],
  ];
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, width, height);
  for (const [x, y, radius, color] of blobs) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(244, 241, 234, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }
  // 줄무늬가 있어야 렌즈가 뒤를 휘게 보여 주는 것이 눈에 띈다.
  ctx.strokeStyle = 'rgba(22, 22, 26, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -height; x < width; x += 12) {
    ctx.moveTo(x, height);
    ctx.lineTo(x + height, 0);
  }
  ctx.stroke();
}

function paintBar(ctx: Context2D, data: SegmentedData, lens: boolean) {
  const { bar, labels } = data;
  const width = bar.width / labels.length;
  ctx.save();
  ctx.shadowColor = 'rgba(22, 22, 26, 0.12)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.beginPath();
  ctx.roundRect(bar.x, bar.y, bar.width, bar.height, bar.height / 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(
    bar.x + 0.5,
    bar.y + 0.5,
    bar.width - 1,
    bar.height - 1,
    bar.height / 2,
  );
  ctx.stroke();
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = lens ? '#16161a' : 'rgba(22, 22, 26, 0.5)';
  labels.forEach((label, i) => {
    ctx.fillText(label, bar.x + width * (i + 0.5), bar.y + bar.height / 2 + 1);
  });
}

// 렌즈 밖과 렌즈 안의 장면을 미리 그려 둔다. 렌즈 안에서는 글자를 진하게 써서 고른 칸이 떠오르게 한다.
function paintScene(size: ViewContext, data: SegmentedData, lens: boolean) {
  const canvas = makeCanvas(
    Math.round(size.width * size.dpr),
    Math.round(size.height * size.dpr),
  );
  const ctx = canvas.getContext('2d') as Context2D;
  ctx.scale(size.dpr, size.dpr);
  paintBackdrop(ctx, size, data.bar);
  paintBar(ctx, data, lens);
  return canvas;
}

function lensPath(
  ctx: Context2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  inset = 0,
) {
  ctx.roundRect(
    cx - w / 2 + inset,
    cy - h / 2 + inset,
    w - inset * 2,
    h - inset * 2,
    h / 2 - inset,
  );
}

function drawScaled(
  ctx: Context2D,
  scene: AnyCanvas,
  size: ViewContext,
  cx: number,
  cy: number,
  scale: number,
) {
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  ctx.drawImage(scene, 0, 0, size.width, size.height);
}

// 렌즈 안은 뒤를 키워 보여 주고, 가장자리 띠는 렌즈 밖까지 줄여 담아 유리가 빛을 휘는 것처럼 보이게 한다.
function drawLens(
  state: SegmentedState,
  cx: number,
  cy: number,
  w: number,
  h: number,
) {
  const { ctx, size, lensScene, scene, lift } = state;
  if (!lensScene || !scene) {
    return;
  }
  ctx.save();
  ctx.shadowColor = `rgba(22, 22, 26, ${0.16 + 0.1 * lift})`;
  ctx.shadowBlur = 14 + 12 * lift;
  ctx.shadowOffsetY = 3 + 6 * lift;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  lensPath(ctx, cx, cy, w, h);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  lensPath(ctx, cx, cy, w, h);
  ctx.clip();
  drawScaled(ctx, lensScene, size, cx, cy, 1.1 + 0.1 * lift);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  lensPath(ctx, cx, cy, w, h);
  lensPath(ctx, cx, cy, w, h, 5);
  ctx.clip('evenodd');
  drawScaled(ctx, scene, size, cx, cy, 0.8);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  lensPath(ctx, cx, cy, w, h);
  ctx.clip();
  const tint = ctx.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
  tint.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
  tint.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)');
  tint.addColorStop(1, 'rgba(255, 255, 255, 0.16)');
  ctx.fillStyle = tint;
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  const glint = ctx.createRadialGradient(
    cx - w * 0.24,
    cy - h * 0.34,
    0,
    cx - w * 0.24,
    cy - h * 0.34,
    h * 0.8,
  );
  glint.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
  glint.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glint;
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  ctx.restore();
  const rim = ctx.createLinearGradient(
    cx - w / 2,
    cy - h / 2,
    cx + w / 2,
    cy + h / 2,
  );
  rim.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  rim.addColorStop(0.45, 'rgba(255, 255, 255, 0.12)');
  rim.addColorStop(1, 'rgba(255, 255, 255, 0.7)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  lensPath(ctx, cx, cy, w, h, 0.7);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(22, 22, 26, 0.1)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  lensPath(ctx, cx, cy, w, h);
  ctx.stroke();
}

// 렌즈가 바 밖으로 나가지 않게 한다. 끝을 넘은 만큼은 바의 끝에 붙인 채 폭을 줄여, 더 갈 수 없다는 느낌을 준다.
function fit(bar: Rect, x: number, width: number) {
  const min = bar.x + LENS_INSET;
  const max = bar.x + bar.width - LENS_INSET;
  const capped = Math.min(width, max - min);
  const over = Math.max(min - (x - capped / 2), x + capped / 2 - max, 0);
  const squeezed = Math.max(capped - over, capped * MIN_SQUEEZE);
  const center = Math.min(Math.max(x, min + squeezed / 2), max - squeezed / 2);
  return { x: center, width: squeezed };
}

function refreshScene(state: SegmentedState, data: SegmentedData) {
  const { size } = state;
  const key = JSON.stringify([
    size.width,
    size.height,
    size.dpr,
    data.bar,
    data.labels,
  ]);
  if (key === state.sceneKey) {
    return;
  }
  state.sceneKey = key;
  state.scene = paintScene(size, data, false);
  state.lensScene = paintScene(size, data, true);
}

// 누르는 동안 렌즈가 떠올라 손가락을 따라가고, 빠르게 밀수록 옆으로 늘어난다.
// 손을 떼면 고른 칸으로 스프링처럼 돌아간다.
const view = defineView<SegmentedState, SegmentedData>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      scene: null,
      lensScene: null,
      sceneKey: '',
      x: null,
      velocity: 0,
      lift: 0,
      liftVelocity: 0,
      stretch: 0,
      pressLeft: 0,
      pressScale: 1,
      lastAt: 0,
    };
  },
  frame(state, { now, frames, data }) {
    if (!data || data.labels.length === 0 || data.bar.width === 0) {
      return false;
    }
    const { ctx, size } = state;
    const { bar, labels, selected } = data;
    const segment = bar.width / labels.length;
    const target = bar.x + segment * (selected + 0.5);
    const pointer = frames.segments?.pointer;
    refreshScene(state, data);
    state.x ??= target;
    for (const event of frames.segments?.events ?? []) {
      if (event.kind === 'pressed') {
        state.pressLeft = event.rect.x;
        state.pressScale = bar.width / event.rect.width;
      }
    }
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    if (pointer) {
      const first = bar.x + segment / 2;
      const last = bar.x + bar.width - segment / 2;
      const raw =
        bar.x + (pointer.point.x - state.pressLeft) * state.pressScale;
      // 양 끝을 넘어서면 넘은 거리의 일부만 따라가게 해 고무줄처럼 느끼게 한다.
      const over = raw < first ? raw - first : raw > last ? raw - last : 0;
      const follow = raw - over + over * 0.25;
      // 다른 칸을 누르면 순간 이동하지 않고 미끄러져 가도록, 손가락 쪽으로 빠르게 다가가게만 한다.
      const next = state.x + (follow - state.x) * (1 - Math.exp(-dt * 30));
      state.velocity = dt > 0 ? (next - state.x) / dt : 0;
      state.x = next;
    } else {
      state.velocity +=
        ((target - state.x) * STIFFNESS - state.velocity * DAMPING) * dt;
      state.x += state.velocity * dt;
    }
    state.liftVelocity +=
      (((pointer ? 1 : 0) - state.lift) * LIFT_STIFFNESS -
        state.liftVelocity * LIFT_DAMPING) *
      dt;
    state.lift += state.liftVelocity * dt;
    const speed = Math.max(
      Math.abs(state.velocity),
      Math.abs(pointer?.velocity.x ?? 0),
    );
    const stretchTarget = Math.min(speed / 2800, 0.32);
    state.stretch += (stretchTarget - state.stretch) * (1 - Math.exp(-dt * 18));
    const grow = 1 + 0.14 * state.lift;
    const w = (segment - 8) * grow * (1 + state.stretch);
    const h = (bar.height - 8) * grow * (1 - state.stretch * 0.35);
    ctx.clearRect(0, 0, size.width, size.height);
    if (state.scene) {
      ctx.drawImage(state.scene, 0, 0, size.width, size.height);
    }
    const lens = fit(bar, state.x, w);
    drawLens(state, lens.x, bar.y + bar.height / 2, lens.width, h);
    const settled =
      !pointer &&
      Math.abs(target - state.x) < 0.3 &&
      Math.abs(state.velocity) < 5 &&
      Math.abs(state.lift) < 0.005 &&
      Math.abs(state.liftVelocity) < 0.05 &&
      state.stretch < 0.002;
    if (settled) {
      state.x = target;
      state.lift = 0;
      state.stretch = 0;
    }
    return !settled;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
    state.sceneKey = '';
  },
});

export { view };
export type { SegmentedData };
