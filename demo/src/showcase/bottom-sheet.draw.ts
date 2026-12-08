import { defineView } from 'fullrate';

import type { ViewContext } from 'fullrate';

const CARDS = [
  { title: '오늘의 일정', tint: '#ffe7dc' },
  { title: '가까운 정류장', tint: '#e5efff' },
  { title: '최근 본 장소', tint: '#e7f6ea' },
  { title: '저장한 경로', tint: '#f3e8ff' },
];
const FONT = 'Pretendard, -apple-system, system-ui, sans-serif';

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// 시트 뒤의 화면을 그린다. 시트가 올라올수록(progress 0에서 1로) 뒤 화면이 조금 작아지고, 모서리가 둥글어지며, 어두워진다.
// 시트는 네이티브 스크롤로 움직이고, 이 효과만 시트 스크롤 위치를 따라 그린다.
function scene(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.fillStyle = '#f6f5f2';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#16161a';
  ctx.font = `800 22px ${FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillText('둘러보기', 24, 28);
  const cardWidth = width - 48;
  CARDS.forEach(({ title, tint }, i) => {
    const y = 76 + i * 92;
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.roundRect(24, y, cardWidth, 76, 16);
    ctx.fill();
    ctx.fillStyle = '#16161a';
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(title, 44, y + 20);
    ctx.fillStyle = 'rgba(22, 22, 26, 0.5)';
    ctx.font = `500 13px ${FONT}`;
    ctx.fillText('시트를 올리면 이 화면이 뒤로 물러난다', 44, y + 44);
  });
}

const view = defineView({
  setup(context) {
    return { ctx: contextOf(context), size: context };
  },
  frame(state, { scrolls }) {
    const { ctx, size } = state;
    const sheet = scrolls.sheet;
    const progress =
      sheet && sheet.max.y > 0 ? sheet.position.y / sheet.max.y : 0;
    const t = Math.min(Math.max(progress, 0), 1);
    const scale = 1 - 0.06 * t;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.fillStyle = '#16161a';
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.save();
    ctx.translate(size.width / 2, 12 * t);
    ctx.scale(scale, scale);
    ctx.translate(-size.width / 2, 0);
    ctx.beginPath();
    ctx.roundRect(0, 0, size.width, size.height, 18 * t);
    ctx.clip();
    scene(ctx, size.width, size.height);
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
