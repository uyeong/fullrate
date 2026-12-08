import { defineView } from 'fullrate';

import type { Rect, ViewContext } from 'fullrate';

interface CarouselData {
  page: number;
  count: number;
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
  { label: '새벽', from: '#1e2a4a', to: '#3a5480' },
  { label: '아침', from: '#8a4e2a', to: '#a87a3a' },
  { label: '한낮', from: '#1b5e4c', to: '#3f8a6c' },
  { label: '노을', from: '#8a2f3e', to: '#a8564a' },
  { label: '밤', from: '#141414', to: '#2e2a3c' },
];
// 슬라이드 양옆으로 다음 장이 조금 보이게 남기는 폭이다.
const PEEK = 40;
const GAP = 16;
const STIFFNESS = 260;
const DAMPING = 30;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

// 끄는 영역 가운데에 놓인 슬라이드 한 장의 자리다. 손을 뗄 때의 판정과 그리기가 같은 간격을 쓰게 메인 스레드도 이 함수로 구한다.
function slideOf(area: Rect): Rect {
  const width = Math.min(area.width - PEEK * 2, 560);
  return { ...area, x: area.x + (area.width - width) / 2, width };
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
  frame(state, { now, frames, layout, data }) {
    const { ctx, size } = state;
    const area = layout.carousel?.[0];
    if (!data || !area) {
      return false;
    }
    const track = slideOf(area);
    const { page, count } = data;
    const spacing = track.width + GAP;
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

export { GAP, SLIDES, slideOf, view };
export type { CarouselData };
