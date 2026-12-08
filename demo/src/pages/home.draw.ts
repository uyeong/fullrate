import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { ViewContext } from 'fullrate';

interface Mark {
  x: number;
  y: number;
  at: number;
}

const TRAIL_MS = 360;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

const view = defineView({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      origin: { x: 0, y: 0 },
      marks: [] as Mark[],
      down: false,
    };
  },
  frame(state, { now, frames }) {
    const { ctx, size, marks } = state;
    for (const event of frames.trail?.events ?? []) {
      if (event.kind === 'pressed') {
        state.origin = { x: event.rect.x, y: event.rect.y };
        state.down = true;
      }
      if (event.kind === 'released' || event.kind === 'cancelled') {
        state.down = false;
      }
      marks.push({
        x: event.point.x - state.origin.x,
        y: event.point.y - state.origin.y,
        at: event.at,
      });
    }
    while (marks.length > 0 && now - (marks[0]?.at ?? now) > TRAIL_MS) {
      marks.shift();
    }
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.lineCap = 'round';
    for (let i = 1; i < marks.length; i += 1) {
      const from = marks[i - 1];
      const to = marks[i];
      if (!from || !to) {
        continue;
      }
      const life = 1 - (now - to.at) / TRAIL_MS;
      ctx.strokeStyle = alpha(palette.accent, Math.max(life, 0) * 0.5);
      ctx.lineWidth = 6 + life * 10;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    const last = marks.at(-1);
    if (state.down && last) {
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    return marks.length > 0;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { view };
