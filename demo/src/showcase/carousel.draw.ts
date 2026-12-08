import { defineView } from 'fullrate';

import type { Rect, ViewContext } from 'fullrate';

interface CarouselData {
  // 캔버스 기준 슬라이드가 보이는 영역
  track: Rect;
  page: number;
  count: number;
  gap: number;
}

interface CarouselState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  // 첫 슬라이드에서 얼마나 넘겼는지(CSS 픽셀)
  x: number | null;
  velocity: number;
  start: number;
  lastAt: number;
}

const SLIDES = [
  { label: '새벽', from: '#2b3a67', to: '#496a9e' },
  { label: '아침', from: '#ff9a62', to: '#ffcf70' },
  { label: '한낮', from: '#2fa58f', to: '#8ad6b4' },
  { label: '노을', from: '#d1495b', to: '#f28f6b' },
  { label: '밤', from: '#16161a', to: '#3d3550' },
];
const STIFFNESS = 260;
const DAMPING = 30;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// 넘은 거리가 길수록 덜 따라가게 해, 끝에서 당길수록 무거워지는 고무줄처럼 느끼게 한다.
function rubber(over: number, width: number) {
  return (over * 0.55) / (1 + Math.abs(over) / width);
}

function drawSlide(
  ctx: CanvasRenderingContext2D,
  index: number,
  left: number,
  track: Rect,
) {
  const slide = SLIDES[index % SLIDES.length];
  const gradient = ctx.createLinearGradient(
    left,
    track.y,
    left + track.width,
    track.y + track.height,
  );
  gradient.addColorStop(0, slide.from);
  gradient.addColorStop(1, slide.to);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.roundRect(left, track.y, track.width, track.height, 20);
  ctx.fill();
  ctx.fillStyle = 'rgb(255 255 255 / 0.92)';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(`${index + 1} / ${SLIDES.length}`, left + 24, track.y + 40);
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText(slide.label, left + 24, track.y + track.height - 32);
}

// 슬라이드 띠를 그린다. 끄는 동안에는 손가락을 따라가고, 손을 떼면 고른 쪽으로 스프링처럼 넘어간다.
const view = defineView<CarouselState, CarouselData>({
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
    if (!data) {
      return false;
    }
    const { track, page, count, gap } = data;
    const spacing = track.width + gap;
    const target = page * spacing;
    const frame = frames.carousel;
    const pointer = frame?.pointer;
    state.x ??= target;
    for (const event of frame?.events ?? []) {
      if (event.kind === 'pressed') {
        state.start = state.x;
      }
      if (event.kind === 'released' || event.kind === 'cancelled') {
        state.velocity = -event.velocity.x;
      }
    }
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    if (pointer) {
      const last = (count - 1) * spacing;
      const raw = state.start - pointer.offset.x;
      const over = raw < 0 ? raw : raw > last ? raw - last : 0;
      state.x = raw - over + rubber(over, track.width);
    } else {
      state.velocity +=
        ((target - state.x) * STIFFNESS - state.velocity * DAMPING) * dt;
      state.x += state.velocity * dt;
    }
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, track.y - 20, size.width, track.height + 40);
    ctx.clip();
    for (let i = 0; i < count; i += 1) {
      const left = track.x + i * spacing - state.x;
      if (left + track.width > 0 && left < size.width) {
        drawSlide(ctx, i, left, track);
      }
    }
    ctx.restore();
    const settled =
      Math.abs(target - state.x) < 0.3 && Math.abs(state.velocity) < 5;
    if (settled && !pointer) {
      state.x = target;
      state.velocity = 0;
    }
    return !settled || Boolean(pointer);
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
    // 크기가 바뀌면 간격이 달라지므로, 다음 프레임에 지금 페이지 자리에서 다시 시작한다.
    state.x = null;
  },
});

export { SLIDES, view };
export type { CarouselData };
