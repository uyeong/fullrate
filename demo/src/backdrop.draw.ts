import { defineView } from 'fullrate';

import { alpha, palette } from './palette';

import type { ViewContext } from 'fullrate';

interface BackdropData {
  still: boolean;
}

interface BackdropState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  start: number;
}

const GAP = 28;
const DOT = 1.4;
// 느려야 배경이 글을 방해하지 않는다.
const PERIOD = 9000;
const WAVELENGTH = 520;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function paint({ ctx, size }: BackdropState, time: number) {
  const { width, height } = size;
  const phase = (time / PERIOD) * Math.PI * 2;
  const cx = width / 2;
  const reach = Math.max(width, height) * 0.75;
  ctx.clearRect(0, 0, width, height);
  for (let y = GAP / 2; y < height; y += GAP) {
    for (let x = GAP / 2; x < width; x += GAP) {
      const fade = Math.max(0, 1 - Math.hypot((x - cx) * 0.8, y) / reach);
      if (fade <= 0) {
        continue;
      }
      const along = ((x + y * 0.6) / WAVELENGTH) * Math.PI * 2;
      const crest = Math.max(0, Math.sin(along - phase)) ** 6;
      const ripple =
        0.5 + 0.5 * Math.sin(along * 0.37 + y * 0.004 - phase * 0.6);
      const glow = crest * (0.4 + 0.6 * ripple) * fade;
      const radius = DOT + glow * 0.9;
      ctx.fillStyle =
        glow > 0.18
          ? alpha(palette.accent, Math.min(0.85, glow * 1.1))
          : alpha(palette.faint, (0.16 + glow) * fade);
      ctx.fillRect(x - radius / 2, y - radius / 2, radius, radius);
    }
  }
}

const view = defineView<BackdropState, BackdropData>({
  setup(context) {
    return { ctx: contextOf(context), size: context, start: -1 };
  },
  frame(state, { now, data }) {
    if (state.start < 0) {
      state.start = now;
    }
    const still = data?.still ?? false;
    paint(state, still ? PERIOD * 0.15 : now - state.start);
    return !still;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export type { BackdropData };
export { view };
