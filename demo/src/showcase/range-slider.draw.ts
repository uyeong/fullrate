import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';
import { xOf } from './range-slider.rules';

import type { Thumb } from './range-slider.rules';
import type { ViewContext } from 'fullrate';

interface RangeData {
  low: number;
  high: number;
  // 끄는 중인 손잡이다. 이 손잡이는 크게 그린다.
  active: Thumb | null;
  // true면 손가락을 따라가는 값이므로 바로 옮긴다. false면 탭이나 키보드로 뛴 값이므로 남은 차이를 줄여 간다.
  follow: boolean;
  focused: Thumb | null;
}

interface Glide {
  target: number;
  gap: number;
}

interface RangeState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  low: Glide | null;
  high: Glide | null;
  last: number | null;
  grow: Record<Thumb, number>;
}

const TRACK = 6;
const RADIUS = 13;
// 남은 차이가 이 시간 상수로 줄어든다. 80ms면 탭한 자리로 0.3초 안에 닿는다.
const GLIDE_MS = 80;
const GROW_MS = 60;

function settle(
  glide: Glide | null,
  target: number,
  follow: boolean,
  decay: number,
): Glide {
  if (!glide) {
    return { target, gap: 0 };
  }
  const jumped = follow ? 0 : glide.target - target;
  const gap = (glide.gap + jumped) * decay;
  return { target, gap: Math.abs(gap) < 0.01 ? 0 : gap };
}

function shown(glide: Glide) {
  return glide.target + glide.gap;
}

const view = defineView<RangeState, RangeData>({
  setup: (context) => {
    const ctx = context.canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.setTransform(context.dpr, 0, 0, context.dpr, 0, 0);
    return {
      ctx,
      size: context,
      low: null,
      high: null,
      last: null,
      grow: { low: 0, high: 0 },
    };
  },
  frame: (state, { now, layout, data }) => {
    const rect = layout.range?.[0];
    const { ctx, size } = state;
    ctx.clearRect(0, 0, size.width, size.height);
    if (!rect || !data) {
      return false; // 처음 몇 프레임에는 영역이 아직 없다
    }
    const dt = state.last === null ? 0 : Math.min(64, now - state.last);
    state.last = now;
    const decay = Math.exp(-dt / GLIDE_MS);
    state.low = settle(state.low, data.low, data.follow, decay);
    state.high = settle(state.high, data.high, data.follow, decay);
    const grow = 1 - Math.exp(-dt / GROW_MS);
    for (const thumb of ['low', 'high'] as const) {
      const goal = data.active === thumb ? 1 : 0;
      state.grow[thumb] += (goal - state.grow[thumb]) * grow;
      if (Math.abs(goal - state.grow[thumb]) < 0.01) {
        state.grow[thumb] = goal;
      }
    }
    const lowX = xOf(shown(state.low), rect);
    // 줄어드는 차이 때문에 그리는 도중 두 손잡이가 엇갈려 보이지 않게 한다.
    const highX = Math.max(lowX, xOf(shown(state.high), rect));
    const y = rect.y + rect.height / 2;
    ctx.lineCap = 'round';
    ctx.lineWidth = TRACK;
    ctx.strokeStyle = palette.track;
    ctx.beginPath();
    ctx.moveTo(xOf(0, rect), y);
    ctx.lineTo(xOf(100, rect), y);
    ctx.stroke();
    ctx.strokeStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(lowX, y);
    ctx.lineTo(highX, y);
    ctx.stroke();
    const thumbs: [Thumb, number][] = [
      ['low', lowX],
      ['high', highX],
    ];
    // 끄는 손잡이를 나중에 그려, 겹쳤을 때 위에 보이게 한다.
    thumbs.sort(([a]) => (a === data.active ? 1 : -1));
    for (const [thumb, x] of thumbs) {
      const g = state.grow[thumb];
      if (g > 0) {
        ctx.fillStyle = alpha(palette.accent, 0.18 * g);
        ctx.beginPath();
        ctx.arc(x, y, RADIUS + 12 * g, 0, Math.PI * 2);
        ctx.fill();
      }
      if (data.focused === thumb) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = palette.accentInk;
        ctx.beginPath();
        ctx.arc(x, y, RADIUS + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = palette.ink;
      ctx.beginPath();
      ctx.arc(x, y, RADIUS + 2 * g, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = palette.accent;
      ctx.stroke();
    }
    const moving =
      state.low.gap !== 0 ||
      state.high.gap !== 0 ||
      state.grow.low !== (data.active === 'low' ? 1 : 0) ||
      state.grow.high !== (data.active === 'high' ? 1 : 0);
    if (!moving) {
      state.last = null;
    }
    return moving;
  },
  resize: (state, context) => {
    state.ctx.setTransform(context.dpr, 0, 0, context.dpr, 0, 0);
    state.size = context;
  },
});

export { view };
export type { RangeData };
