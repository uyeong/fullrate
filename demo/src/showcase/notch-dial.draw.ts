import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { Rect, ViewContext } from 'fullrate';

interface NotchDialData {
  // 위쪽이 0이고 시계 방향이 양수인 라디안이다. ±π에서 끊지 않고 돈 만큼 쌓는다.
  angle: number;
  held: boolean;
  // 손을 뗄 때의 각속도(rad/s)다.
  spin: number;
}

const DETENTS = 12;
const STEP = (Math.PI * 2) / DETENTS;
const STIFFNESS = 260;
const DAMPING = 22;
const GRIPS = 36;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function nearestDetent(angle: number) {
  return Math.round(angle / STEP);
}

function draw(
  ctx: CanvasRenderingContext2D,
  size: ViewContext,
  knob: Rect,
  angle: number,
) {
  const x = knob.x + knob.width / 2;
  const y = knob.y + knob.height / 2;
  const radius = knob.width / 2;
  const active = ((nearestDetent(angle) % DETENTS) + DETENTS) % DETENTS;
  ctx.clearRect(0, 0, size.width, size.height);
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < DETENTS; i += 1) {
    const a = i * STEP;
    const major = i % 3 === 0;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle =
      i === active
        ? palette.accent
        : major
          ? palette.ink
          : alpha(palette.ink, 0.2);
    ctx.beginPath();
    ctx.roundRect(-2, -radius - 26, 4, major ? 16 : 11, 2);
    ctx.fill();
    ctx.restore();
  }
  // 바깥 호는 한 바퀴 안에서 어디까지 돌았는지 보여 준다. 여러 바퀴를 돌면 바퀴 수는 숫자로만 읽는다.
  const turn = angle - Math.floor(angle / (Math.PI * 2)) * Math.PI * 2;
  ctx.strokeStyle = palette.accentSoft;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, radius + 4, -Math.PI / 2, -Math.PI / 2 + turn);
  ctx.stroke();
  ctx.shadowColor = alpha('#000000', 0.5);
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  const body = ctx.createRadialGradient(
    -radius * 0.3,
    -radius * 0.4,
    radius * 0.1,
    0,
    0,
    radius,
  );
  body.addColorStop(0, palette.line);
  body.addColorStop(1, palette.surface);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.rotate(angle);
  ctx.strokeStyle = alpha('#000000', 0.3);
  ctx.lineWidth = 2;
  for (let i = 0; i < GRIPS; i += 1) {
    ctx.save();
    ctx.rotate((i / GRIPS) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, -radius + 8);
    ctx.lineTo(0, -radius + 18);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = palette.surface2;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.roundRect(-3.5, -radius * 0.58, 7, radius * 0.26, 3.5);
  ctx.fill();
  ctx.restore();
}

// 끄는 동안에는 받은 각도를 그대로 그리고, 손을 떼면 그때의 각속도를 이어받아 가장 가까운 노치로 스프링처럼 돌아간다.
const view = defineView<
  {
    ctx: CanvasRenderingContext2D;
    size: ViewContext;
    angle: number | null;
    spin: number;
    held: boolean;
    lastAt: number;
  },
  NotchDialData
>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      angle: null,
      spin: 0,
      held: false,
      lastAt: 0,
    };
  },
  frame(state, { now, layout, data }) {
    const knob = layout.dial?.[0];
    if (!data || !knob) {
      return false;
    }
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    const target = nearestDetent(data.angle) * STEP;
    state.lastAt = now;
    state.angle ??= data.angle;
    if (data.held) {
      state.angle = data.angle;
      state.spin = 0;
    } else {
      if (state.held) {
        state.spin = data.spin;
      }
      state.spin +=
        ((target - state.angle) * STIFFNESS - state.spin * DAMPING) * dt;
      state.angle += state.spin * dt;
    }
    state.held = data.held;
    const settled =
      !data.held &&
      Math.abs(target - state.angle) < 0.002 &&
      Math.abs(state.spin) < 0.05;
    if (settled) {
      state.angle = target;
      state.spin = 0;
    }
    draw(state.ctx, state.size, knob, state.angle);
    return !settled && !data.held;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { nearestDetent, STEP, view };
export type { NotchDialData };
