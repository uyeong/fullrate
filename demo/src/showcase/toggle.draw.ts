import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { Rect, ViewContext } from 'fullrate';

interface ToggleData {
  checked: boolean[];
}

interface Knob {
  // 0이면 왼쪽(꺼짐), 1이면 오른쪽(켜짐)
  position: number;
  velocity: number;
  // 누르는 동안 1로 다가가, 손잡이를 옆으로 조금 늘린다.
  press: number;
}

const PAD = 3;
const STIFFNESS = 700;
const DAMPING = 42;
const OFF = channels(palette.track);
const ON = channels(palette.accent);

function channels(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function travelOf(rect: Rect) {
  return rect.width - rect.height;
}

function mix(t: number) {
  const k = Math.max(0, Math.min(1, t));
  const [r, g, b] = OFF.map((from, i) => Math.round(from + (ON[i] - from) * k));
  return `rgb(${r} ${g} ${b})`;
}

function draw(ctx: CanvasRenderingContext2D, rect: Rect, knob: Knob) {
  const size = rect.height - PAD * 2;
  const stretch = knob.press * 6;
  const clamped = Math.max(0, Math.min(1, knob.position));
  const x = rect.x + PAD + clamped * (travelOf(rect) - stretch);
  ctx.fillStyle = mix(knob.position);
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 999);
  ctx.fill();
  ctx.save();
  ctx.shadowColor = alpha('#000000', 0.4);
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(x, rect.y + PAD, size + stretch, size, 999);
  ctx.fill();
  ctx.restore();
}

// 스위치마다 손잡이를 그린다. 끄는 동안에는 손가락을 따라가고, 손을 떼면 앱이 정한 쪽으로 스프링처럼 간다.
const view = defineView<
  {
    ctx: CanvasRenderingContext2D;
    size: ViewContext;
    knobs: Knob[];
    // 누른 스위치와 누를 때의 손잡이 위치
    held: { index: number; start: number } | null;
    lastAt: number;
  },
  ToggleData
>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      knobs: [],
      held: null,
      lastAt: 0,
    };
  },
  frame(state, { now, frames, layout, data }) {
    const { ctx, size } = state;
    const checked = data?.checked ?? [];
    const switches = checked.flatMap((_, i) => layout.toggles?.[i] ?? []);
    const frame = frames.toggles;
    const pointer = frame?.pointer ?? null;
    if (switches.length === 0 || switches.length !== checked.length) {
      return false;
    }
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    state.knobs = switches.map(
      (_, i) =>
        state.knobs[i] ?? {
          position: checked[i] ? 1 : 0,
          velocity: 0,
          press: 0,
        },
    );
    for (const event of frame?.events ?? []) {
      const index = Number(event.id);
      if (event.kind === 'pressed' && state.knobs[index]) {
        state.held = { index, start: state.knobs[index].position };
      }
      if (event.kind === 'released' || event.kind === 'cancelled') {
        state.held = null;
      }
    }
    if (!pointer) {
      state.held = null;
    }
    ctx.clearRect(0, 0, size.width, size.height);
    let moving = false;
    state.knobs.forEach((knob, i) => {
      const rect = switches[i];
      const held = state.held?.index === i ? state.held : null;
      const target = checked[i] ? 1 : 0;
      knob.press += ((held ? 1 : 0) - knob.press) * Math.min(1, dt * 18);
      if (held && pointer) {
        const raw = held.start + pointer.offset.x / travelOf(rect);
        // 끝을 넘어서면 넘은 거리의 일부만 따라가, 트랙 밖으로 빠지지 않고 버티는 느낌을 준다.
        const over = raw < 0 ? raw : raw > 1 ? raw - 1 : 0;
        knob.position = raw - over + over * 0.15;
        knob.velocity = pointer.velocity.x / travelOf(rect);
      } else {
        knob.velocity +=
          ((target - knob.position) * STIFFNESS - knob.velocity * DAMPING) * dt;
        knob.position += knob.velocity * dt;
        const settled =
          Math.abs(target - knob.position) < 0.002 &&
          Math.abs(knob.velocity) < 0.02;
        if (settled) {
          knob.position = target;
          knob.velocity = 0;
        }
        moving ||= !settled;
      }
      moving ||= Math.abs((held ? 1 : 0) - knob.press) > 0.01;
      draw(ctx, rect, knob);
    });
    return moving || Boolean(state.held);
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { view };
export type { ToggleData };
