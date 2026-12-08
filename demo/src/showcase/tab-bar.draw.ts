import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { Rect, ViewContext } from 'fullrate';

interface TabBarData {
  labels: string[];
  selected: number;
}

const STIFFNESS = 520;
const DAMPING = 34;
const TRACK = alpha(palette.ink, 0.06);
const FONT = '600 14px Pretendard, -apple-system, system-ui, sans-serif';
// 끝을 넘겨 끌 때 알약이 줄어드는 최대 비율. 알약은 바 밖으로 나가지 않는다.
const MAX_SQUASH = 0.25;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function labels(
  ctx: CanvasRenderingContext2D,
  tabs: Rect[],
  texts: string[],
  color: string,
) {
  ctx.fillStyle = color;
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  tabs.forEach((tab, i) =>
    ctx.fillText(texts[i] ?? '', tab.x + tab.width / 2, tab.y + tab.height / 2),
  );
}

// 바, 글자, 선택 표시(알약)를 모두 그린다. 끄는 동안 알약은 손가락을 따라가고, 손을 떼면 선택한 탭으로 스프링처럼 돌아간다.
// 글자는 알약 밖은 회색으로, 알약 안은 강조색 위의 글자색으로 그려, 알약이 어느 탭 위에 있어도 글자가 보인다.
const view = defineView<
  {
    ctx: CanvasRenderingContext2D;
    size: ViewContext;
    x: number | null;
    velocity: number;
    start: number;
    lastAt: number;
  },
  TabBarData
>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      x: null,
      velocity: 0,
      start: 0,
      lastAt: 0,
    };
  },
  frame(state, { now, frames, layout, data }) {
    const { ctx, size } = state;
    const texts = data?.labels ?? [];
    const tabs = texts.flatMap((_, i) => layout.tabs?.[i] ?? []);
    const selected = tabs[data?.selected ?? 0];
    const first = tabs[0];
    const last = tabs.at(-1);
    const pointer = frames.tabs?.pointer;
    if (!selected || !first || !last) {
      return false;
    }
    state.x ??= selected.x;
    for (const event of frames.tabs?.events ?? []) {
      if (event.kind === 'pressed') {
        state.start = state.x;
      }
    }
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    if (pointer) {
      state.x = state.start + pointer.offset.x;
      state.velocity = pointer.velocity.x;
    } else {
      state.velocity +=
        ((selected.x - state.x) * STIFFNESS - state.velocity * DAMPING) * dt;
      state.x += state.velocity * dt;
    }
    // 끝을 넘은 거리만큼 알약을 줄이되, 바깥 끝은 바의 끝에 붙여 둔다.
    const over =
      state.x < first.x ? first.x - state.x : Math.max(state.x - last.x, 0);
    const squash = Math.min(over / selected.width, 1) * MAX_SQUASH;
    const width = selected.width * (1 - squash);
    const left =
      state.x < first.x
        ? first.x
        : state.x > last.x
          ? last.x + selected.width - width
          : state.x;
    const pill = new Path2D();
    pill.roundRect(
      left + 6,
      selected.y + 6,
      width - 12,
      selected.height - 12,
      999,
    );
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.fillStyle = TRACK;
    ctx.beginPath();
    ctx.roundRect(
      first.x,
      first.y,
      last.x + last.width - first.x,
      first.height,
      999,
    );
    ctx.fill();
    labels(ctx, tabs, texts, palette.muted);
    ctx.fillStyle = palette.accent;
    ctx.fill(pill);
    ctx.save();
    ctx.clip(pill);
    labels(ctx, tabs, texts, palette.on);
    ctx.restore();
    const settled =
      Math.abs(selected.x - state.x) < 0.3 && Math.abs(state.velocity) < 5;
    if (settled && !pointer) {
      state.x = selected.x;
    }
    return !settled || Boolean(pointer);
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { view };
export type { TabBarData };
