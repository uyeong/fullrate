import { defineView } from 'fullrate';

import { palette } from '../palette';

import type { ViewContext } from 'fullrate';

interface BottomSheetData {
  heading: string;
  cards: string[];
  caption: string;
}

const TINTS = ['#2e2420', '#1f2733', '#1d2b22', '#2a2233'];
const FONT = 'Pretendard, -apple-system, system-ui, sans-serif';

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function scene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: BottomSheetData | undefined,
) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = palette.ink;
  ctx.font = `800 22px ${FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillText(text?.heading ?? '', 24, 28);
  const cardWidth = width - 48;
  TINTS.forEach((tint, i) => {
    const y = 76 + i * 92;
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.roundRect(24, y, cardWidth, 76, 16);
    ctx.fill();
    ctx.fillStyle = palette.ink;
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(text?.cards[i] ?? '', 44, y + 20);
    ctx.fillStyle = palette.muted;
    ctx.font = `500 13px ${FONT}`;
    ctx.fillText(text?.caption ?? '', 44, y + 44);
  });
}

const view = defineView<
  { ctx: CanvasRenderingContext2D; size: ViewContext },
  BottomSheetData
>({
  setup(context) {
    return { ctx: contextOf(context), size: context };
  },
  frame(state, { scrolls, data }) {
    const { ctx, size } = state;
    const sheet = scrolls.sheet;
    const progress =
      sheet && sheet.max.y > 0 ? sheet.position.y / sheet.max.y : 0;
    const t = Math.min(Math.max(progress, 0), 1);
    const scale = 1 - 0.06 * t;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.save();
    ctx.translate(size.width / 2, 12 * t);
    ctx.scale(scale, scale);
    ctx.translate(-size.width / 2, 0);
    ctx.beginPath();
    ctx.roundRect(0, 0, size.width, size.height, 18 * t);
    ctx.clip();
    scene(ctx, size.width, size.height, data);
    ctx.fillStyle = `rgba(0, 0, 0, ${0.4 * t})`;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.restore();
    return false;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { view };
export type { BottomSheetData };
