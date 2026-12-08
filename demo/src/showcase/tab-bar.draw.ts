import { defineView } from 'fullrate';

import type { Rect, ViewContext } from 'fullrate';

interface TabBarData {
  // 무대 기준 탭 영역
  tabs: Rect[];
  selected: number;
}

const STIFFNESS = 520;
const DAMPING = 34;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// 선택 표시(알약)를 그린다. 끄는 동안에는 손가락을 따라가고, 손을 떼면 선택한 탭으로 스프링처럼 돌아간다.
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
  frame(state, { now, frames, data }) {
    const { ctx, size } = state;
    const tabs = data?.tabs ?? [];
    const selected = tabs[data?.selected ?? 0];
    const pointer = frames.tabs?.pointer;
    if (!selected) {
      return false;
    }
    const target = selected.x;
    state.x ??= target;
    for (const event of frames.tabs?.events ?? []) {
      if (event.kind === 'pressed') {
        state.start = state.x;
      }
    }
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    if (pointer) {
      const first = tabs[0]?.x ?? 0;
      const last = tabs.at(-1)?.x ?? 0;
      const raw = state.start + pointer.offset.x;
      // 양 끝을 넘어서면 넘은 거리의 일부만 따라가게 해 고무줄처럼 느끼게 한다.
      const over = raw < first ? raw - first : raw > last ? raw - last : 0;
      state.x = raw - over + over * 0.3;
      state.velocity = pointer.velocity.x;
    } else {
      state.velocity +=
        ((target - state.x) * STIFFNESS - state.velocity * DAMPING) * dt;
      state.x += state.velocity * dt;
    }
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.fillStyle = '#16161a';
    ctx.beginPath();
    ctx.roundRect(
      state.x + 6,
      selected.y + 6,
      selected.width - 12,
      selected.height - 12,
      999,
    );
    ctx.fill();
    const settled =
      Math.abs(target - state.x) < 0.3 && Math.abs(state.velocity) < 5;
    if (settled && !pointer) {
      state.x = target;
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
