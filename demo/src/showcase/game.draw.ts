import { defineView } from 'fullrate';

import { palette } from '../palette';

import type { Point, ViewContext } from 'fullrate';

interface GameData {
  // 그리기 모듈이 점수를 알릴 BroadcastChannel 이름이다.
  channel: string;
}

type Phase = 'ready' | 'playing' | 'over';

interface GameReport {
  phase: Phase;
  score: number;
  lives: number;
  best: number;
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  spark: boolean;
  born: number;
}

interface Burst {
  x: number;
  y: number;
  at: number;
  spark: boolean;
}

interface GameState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  channel: BroadcastChannel | null;
  phase: Phase;
  score: number;
  lives: number;
  best: number;
  catcher: Point;
  trail: Point[];
  start: Point;
  held: boolean;
  motes: Mote[];
  bursts: Burst[];
  startedAt: number;
  lastAt: number;
  nextMoteAt: number;
  nextSparkAt: number;
  hurtUntil: number;
}

const GROUP = 'pad';
const LIVES = 3;
const CATCHER_R = 14;
const HURT_MS = 900;
const BURST_MS = 420;
const TRAIL = 10;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

// 화면 가장자리 한 곳에서 태어나 무대 안쪽의 아무 지점을 향해 흘러간다.
function spawn(state: GameState, spark: boolean, now: number): Mote {
  const { width, height } = state.size;
  const edge = Math.floor(Math.random() * 4);
  const along = Math.random();
  const x = edge === 0 ? -20 : edge === 1 ? width + 20 : along * width;
  const y = edge === 2 ? -20 : edge === 3 ? height + 20 : along * height;
  const aimX = spark ? state.catcher.x : width * (0.2 + Math.random() * 0.6);
  const aimY = spark ? state.catcher.y : height * (0.2 + Math.random() * 0.6);
  const level = (now - state.startedAt) / 1000;
  const speed = (spark ? 90 : 60) + Math.random() * 40 + level * 2.5;
  const length = Math.hypot(aimX - x, aimY - y) || 1;
  return {
    x,
    y,
    vx: ((aimX - x) / length) * speed,
    vy: ((aimY - y) / length) * speed,
    r: spark ? 7 : 6 + Math.random() * 4,
    spark,
    born: now,
  };
}

function report(state: GameState) {
  const message: GameReport = {
    phase: state.phase,
    score: state.score,
    lives: state.lives,
    best: state.best,
  };
  state.channel?.postMessage(message);
}

function begin(state: GameState, now: number) {
  state.phase = 'playing';
  state.score = 0;
  state.lives = LIVES;
  state.motes = [];
  state.bursts = [];
  state.startedAt = now;
  state.nextMoteAt = now;
  state.nextSparkAt = now + 1500;
  state.hurtUntil = 0;
  report(state);
}

function finish(state: GameState) {
  state.phase = 'over';
  state.best = Math.max(state.best, state.score);
  state.held = false;
  report(state);
}

function step(state: GameState, now: number, dt: number) {
  const { width, height } = state.size;
  const level = (now - state.startedAt) / 1000;
  if (now >= state.nextMoteAt) {
    state.motes.push(spawn(state, false, now));
    state.nextMoteAt = now + Math.max(260, 700 - level * 8);
  }
  if (now >= state.nextSparkAt) {
    state.motes.push(spawn(state, true, now));
    state.nextSparkAt = now + Math.max(360, 1600 - level * 18);
  }
  const kept: Mote[] = [];
  for (const mote of state.motes) {
    mote.x += mote.vx * dt;
    mote.y += mote.vy * dt;
    const outside =
      mote.x < -40 ||
      mote.y < -40 ||
      mote.x > width + 40 ||
      mote.y > height + 40;
    const hit =
      Math.hypot(mote.x - state.catcher.x, mote.y - state.catcher.y) <
      CATCHER_R + mote.r;
    if (hit && !mote.spark) {
      state.score += 1;
      state.bursts.push({ x: mote.x, y: mote.y, at: now, spark: false });
      report(state);
      continue;
    }
    if (hit && now >= state.hurtUntil) {
      state.lives -= 1;
      state.hurtUntil = now + HURT_MS;
      state.bursts.push({ x: mote.x, y: mote.y, at: now, spark: true });
      report(state);
      continue;
    }
    // 화면 밖에서 태어나므로, 들어온 적이 있는 뒤에만 나갔다고 본다.
    if (!outside || now - mote.born < 1500) {
      kept.push(mote);
    }
  }
  state.motes = kept;
  if (state.lives <= 0) {
    finish(state);
  }
}

function draw(state: GameState, now: number) {
  const { ctx, size } = state;
  ctx.clearRect(0, 0, size.width, size.height);
  for (const mote of state.motes) {
    ctx.fillStyle = mote.spark ? palette.red : palette.amber;
    ctx.globalAlpha = mote.spark ? 1 : 0.25;
    ctx.beginPath();
    ctx.arc(mote.x, mote.y, mote.r * (mote.spark ? 1.8 : 2.2), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    if (mote.spark) {
      const spin = now / 120;
      for (let i = 0; i < 8; i += 1) {
        const angle = spin + (i * Math.PI) / 4;
        const radius = i % 2 === 0 ? mote.r * 1.6 : mote.r * 0.6;
        ctx.lineTo(
          mote.x + Math.cos(angle) * radius,
          mote.y + Math.sin(angle) * radius,
        );
      }
      ctx.fillStyle = palette.amber;
    } else {
      ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  for (const burst of state.bursts) {
    const t = (now - burst.at) / BURST_MS;
    ctx.strokeStyle = burst.spark ? palette.red : palette.amber;
    ctx.globalAlpha = 1 - t;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(burst.x, burst.y, 8 + t * 30, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  state.trail.forEach((point, i) => {
    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = ((i + 1) / state.trail.length) * 0.18;
    ctx.beginPath();
    ctx.arc(
      point.x,
      point.y,
      CATCHER_R * ((i + 1) / state.trail.length),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  });
  // 다친 동안에는 깜빡여서 잠시 무적이라는 것을 보여 준다.
  const hurt = now < state.hurtUntil && Math.floor(now / 90) % 2 === 0;
  ctx.globalAlpha = hurt ? 0.3 : 1;
  ctx.fillStyle = state.phase === 'playing' ? palette.ink : palette.faint;
  ctx.beginPath();
  ctx.arc(state.catcher.x, state.catcher.y, CATCHER_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(state.catcher.x, state.catcher.y, CATCHER_R + 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

// 받기를 끌어 빛 알갱이를 모으고 붉은 불꽃을 피하는 게임이다. 게임 상태는 모두 이 모듈에 있다.
// 그리기 모듈은 이어 그릴지만 돌려줄 수 있어서, 점수와 목숨은 BroadcastChannel로 메인 스레드에 알린다.
const view = defineView<GameState, GameData>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      channel: null,
      phase: 'ready',
      score: 0,
      lives: LIVES,
      best: 0,
      catcher: { x: context.width / 2, y: context.height / 2 },
      trail: [],
      start: { x: 0, y: 0 },
      held: false,
      motes: [],
      bursts: [],
      startedAt: 0,
      lastAt: 0,
      nextMoteAt: 0,
      nextSparkAt: 0,
      hurtUntil: 0,
    };
  },
  frame(state, { now, frames, data }) {
    if (data && !state.channel) {
      state.channel = new BroadcastChannel(data.channel);
      report(state);
    }
    const input = frames[GROUP];
    for (const event of input?.events ?? []) {
      if (event.kind === 'pressed') {
        state.start = { ...state.catcher };
        state.held = true;
      }
      if (event.kind === 'released' || event.kind === 'cancelled') {
        state.held = false;
      }
      if (event.kind === 'released' && event.tap && state.phase !== 'playing') {
        begin(state, now);
      }
    }
    // 손가락이 받기를 가리지 않게, 받기는 누른 자리로 뛰지 않고 손가락이 움직인 만큼만 따라간다.
    if (input?.pointer && state.held) {
      const { width, height } = state.size;
      state.catcher = {
        x: clamp(state.start.x + input.pointer.offset.x, 0, width),
        y: clamp(state.start.y + input.pointer.offset.y, 0, height),
      };
    }
    state.trail.push({ ...state.catcher });
    state.trail = state.trail.slice(-TRAIL);
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    if (state.phase === 'playing') {
      step(state, now, dt);
    }
    state.bursts = state.bursts.filter((burst) => now - burst.at < BURST_MS);
    draw(state, now);
    const fading = state.bursts.length > 0 || state.trail.length > 1;
    if (!state.held && state.phase !== 'playing') {
      state.trail = state.trail.slice(1);
    }
    return state.phase === 'playing' || state.held || fading;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
    state.catcher = {
      x: clamp(state.catcher.x, 0, context.width),
      y: clamp(state.catcher.y, 0, context.height),
    };
  },
});

export { view };
export type { GameData, GameReport };
