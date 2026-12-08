import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { ActivePointer, Lock, Rect, ViewContext } from 'fullrate';

interface CardSwipeData {
  // 지금까지 날려 보낸 카드 수다. 늘어나면 맨 위 카드를 last 방향으로 날린다.
  index: number;
  last: { direction: 1 | -1; speed: number };
}

interface Flying {
  index: number;
  x: number;
  y: number;
  vx: number;
}

interface CardState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  index: number;
  pointer: ActivePointer | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lift: number;
  liftVelocity: number;
  depth: number;
  depthVelocity: number;
  flying: Flying[];
  lastAt: number;
}

const CARDS = [
  { name: '노을', color: '#a64a2a' },
  { name: '이끼', color: '#3f6b3a' },
  { name: '바다', color: '#1f5f96' },
  { name: '자두', color: '#7a2f55' },
  { name: '모래', color: '#82632e' },
  { name: '새벽', color: '#3a3f80' },
  { name: '귤', color: '#9c5418' },
  { name: '안개', color: '#526069' },
];
const STIFFNESS = 420;
const DAMPING = 30;
const FLING_MIN_SPEED = 1600;
const MAX_TILT = (14 * Math.PI) / 180;
const LIFT_MAX = 16;
const STACK_GAP = 14;
const STACK_SCALE = 0.05;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// 이 거리를 넘겨 놓으면 넘긴다. 손을 뗄 때의 판정과 표시가 같은 값을 쓰게 메인 스레드도 이 함수로 구한다.
function thresholdOf(card: Rect) {
  return card.width * 0.4;
}

function spring(value: number, velocity: number, target: number, dt: number) {
  const next =
    velocity + ((target - value) * STIFFNESS - velocity * DAMPING) * dt;
  return [value + next * dt, next] as const;
}

// 세로로는 들리는 느낌만 주려고, 끈 거리가 늘수록 LIFT_MAX에 천천히 다가가게 한다.
function rubber(offset: number) {
  return Math.sign(offset) * LIFT_MAX * (1 - Math.exp(-Math.abs(offset) / 80));
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  card: Rect,
  index: number,
  pose: { x: number; y: number; scale: number; lift: number; dim: number },
  stamp: number,
) {
  const { name, color } = CARDS[index % CARDS.length]!;
  const cx = card.x + card.width / 2 + pose.x;
  const cy = card.y + card.height / 2 + pose.y;
  const tilt = Math.max(-1, Math.min(1, pose.x / card.width)) * MAX_TILT;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  ctx.scale(pose.scale, pose.scale);
  ctx.shadowColor = `rgb(0 0 0 / ${0.4 + pose.lift * 0.2})`;
  ctx.shadowBlur = 16 + pose.lift * 22;
  ctx.shadowOffsetY = 6 + pose.lift * 10;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-card.width / 2, -card.height / 2, card.width, card.height, 20);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = `rgb(255 255 255 / ${0.92 - pose.dim})`;
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(
    `${(index % CARDS.length) + 1} / ${CARDS.length}`,
    -card.width / 2 + 20,
    -card.height / 2 + 20,
  );
  ctx.font = '700 40px system-ui, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(name, -card.width / 2 + 20, card.height / 2 - 28);
  if (stamp !== 0) {
    const keep = stamp > 0;
    ctx.globalAlpha = Math.min(1, Math.abs(stamp));
    ctx.translate(keep ? -card.width / 4 : card.width / 4, -card.height / 4);
    ctx.rotate(keep ? -0.25 : 0.25);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-46, -20, 92, 40, 8);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(keep ? '담기' : '넘기기', 0, 1);
  }
  if (pose.dim > 0) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = alpha(palette.deep, pose.dim);
    ctx.beginPath();
    ctx.roundRect(
      -card.width / 2,
      -card.height / 2,
      card.width,
      card.height,
      20,
    );
    ctx.fill();
  }
  ctx.restore();
}

// 잠근 축을 점선과 이름표로 보여 준다.
function drawLock(
  ctx: CanvasRenderingContext2D,
  size: ViewContext,
  card: Rect,
  lock: Lock | null,
) {
  const cx = card.x + card.width / 2;
  const cy = card.y + card.height / 2;
  const label =
    lock === 'x'
      ? '가로로 잠금'
      : lock === 'y'
        ? '세로로 잠금'
        : '방향 판정 중';
  ctx.save();
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  if (lock === 'x') {
    ctx.moveTo(0, cy);
    ctx.lineTo(size.width, cy);
  }
  if (lock === 'y') {
    ctx.moveTo(cx, 44);
    ctx.lineTo(cx, card.y + card.height + 40);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '600 13px system-ui, sans-serif';
  const width = ctx.measureText(label).width + 24;
  ctx.fillStyle = lock ? palette.accent : palette.surface2;
  ctx.beginPath();
  ctx.roundRect(cx - width / 2, 16, width, 28, 999);
  ctx.fill();
  ctx.fillStyle = lock ? palette.on : palette.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, 31);
  ctx.restore();
}

function follow(state: CardState, pointer: ActivePointer) {
  if (pointer.lock === 'x') {
    state.x = pointer.offset.x;
    state.vx = pointer.velocity.x;
  }
  if (pointer.lock === 'y') {
    state.y = rubber(pointer.offset.y);
    state.vy = 0;
  }
}

function settle(state: CardState, dt: number, threshold: number) {
  const pull = Math.min(1, Math.abs(state.x) / threshold) * 0.4;
  const lifted = state.pointer?.lock === 'y' ? 1 : 0;
  if (!state.pointer || state.pointer.lock !== 'x') {
    [state.x, state.vx] = spring(state.x, state.vx, 0, dt);
  }
  if (!state.pointer || state.pointer.lock !== 'y') {
    [state.y, state.vy] = spring(state.y, state.vy, 0, dt);
  }
  [state.lift, state.liftVelocity] = spring(
    state.lift,
    state.liftVelocity,
    lifted,
    dt,
  );
  [state.depth, state.depthVelocity] = spring(
    state.depth,
    state.depthVelocity,
    -pull,
    dt,
  );
  for (const card of state.flying) {
    card.x += card.vx * dt;
  }
  state.flying = state.flying.filter(
    (card) => Math.abs(card.x) < state.size.width + 400,
  );
  return pull;
}

// 손을 뗄 때 넘길지는 메인 스레드가 정하고 index로 알린다. 여기서는 그 결과를 움직임으로 옮긴다.
const view = defineView<CardState, CardSwipeData>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      index: 0,
      pointer: null,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      lift: 0,
      liftVelocity: 0,
      depth: 0,
      depthVelocity: 0,
      flying: [],
      lastAt: 0,
    };
  },
  frame(state, { now, frames, layout, data }) {
    const { ctx, size } = state;
    const card = layout.cards?.[0];
    if (!data || !card) {
      return false;
    }
    const threshold = thresholdOf(card);
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    // 입력 없이 애니메이션만 도는 프레임에는 그룹의 프레임이 없다. 그때는 마지막 포인터를 그대로 쓴다.
    if (frames.cards) {
      state.pointer = frames.cards.pointer;
    }
    while (state.index < data.index) {
      const speed = Math.max(FLING_MIN_SPEED, data.last.speed);
      state.flying.push({
        index: state.index,
        x: state.x,
        y: state.y,
        vx: data.last.direction * speed,
      });
      state.index += 1;
      state.depth += 1;
      state.x = 0;
      state.y = 0;
      state.vx = 0;
      state.vy = 0;
    }
    if (state.pointer) {
      follow(state, state.pointer);
    }
    const pull = settle(state, dt, threshold);
    ctx.clearRect(0, 0, size.width, size.height);
    if (state.pointer) {
      drawLock(ctx, size, card, state.pointer.lock);
    }
    for (let k = 2; k >= 1; k -= 1) {
      const depth = Math.max(0, k + state.depth);
      drawCard(
        ctx,
        card,
        state.index + k,
        {
          x: 0,
          y: depth * STACK_GAP,
          scale: 1 - depth * STACK_SCALE,
          lift: 0,
          dim: Math.min(0.5, depth * 0.18),
        },
        0,
      );
    }
    const topDepth = Math.max(0, state.depth + pull);
    drawCard(
      ctx,
      card,
      state.index,
      {
        x: state.x,
        y: topDepth * STACK_GAP - state.lift * 6 + state.y,
        scale: 1 - topDepth * STACK_SCALE + state.lift * 0.03,
        lift: state.lift,
        dim: Math.min(0.5, topDepth * 0.18),
      },
      state.x / threshold,
    );
    for (const flying of state.flying) {
      drawCard(
        ctx,
        card,
        flying.index,
        { x: flying.x, y: flying.y, scale: 1, lift: 0, dim: 0 },
        Math.sign(flying.x),
      );
    }
    const settled =
      !state.pointer &&
      state.flying.length === 0 &&
      Math.abs(state.x) < 0.3 &&
      Math.abs(state.vx) < 5 &&
      Math.abs(state.y) < 0.3 &&
      Math.abs(state.lift) < 0.01 &&
      Math.abs(state.depth + pull) < 0.005 &&
      Math.abs(state.depthVelocity) < 0.05;
    return !settled;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { thresholdOf, view };
export type { CardSwipeData };
