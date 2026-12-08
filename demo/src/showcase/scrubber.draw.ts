import { defineView } from 'fullrate';

import { alpha, palette } from '../palette';

import type { Point, Rect, ViewContext } from 'fullrate';

interface ScrubberData {
  // 무대 기준 트랙 영역
  track: Rect;
  // 초 단위 재생 위치
  time: number;
  // ZONES의 순서
  zone: number;
  // 누르고 있는 손가락의 무대 기준 위치. 손을 뗐으면 null이다.
  finger: Point | null;
}

const DURATION = 180;
const FPS = 30;
// 트랙 가장자리에서 손가락까지의 세로 거리(CSS 픽셀)가 이 값을 넘을 때마다 한 단계씩 세밀해진다.
const ZONE_EDGES = [48, 112, 176];
const ZONES = [
  { factor: 1, label: '1x 기본' },
  { factor: 1 / 2, label: '1/2x 세밀' },
  { factor: 1 / 4, label: '1/4x 더 세밀' },
  { factor: 1 / 8, label: '1/8x 가장 세밀' },
];
const CHAPTERS = [
  { name: '새벽', top: [38, 44, 92], bottom: [214, 128, 150] },
  { name: '아침', top: [118, 178, 236], bottom: [252, 214, 168] },
  { name: '한낮', top: [74, 152, 232], bottom: [190, 226, 246] },
  { name: '노을', top: [92, 70, 140], bottom: [255, 138, 76] },
  { name: '밤', top: [16, 20, 48], bottom: [52, 60, 112] },
  { name: '별밤', top: [6, 8, 24], bottom: [30, 26, 70] },
];
const CHAPTER_SECONDS = DURATION / CHAPTERS.length;
const ACCENT_SOFT = alpha(palette.accent, 0.08);
const BUBBLE_SHADOW = alpha('#000000', 0.5);
const BUBBLE_WIDTH = 184;
const THUMB_HEIGHT = 100;
const BUBBLE_HEIGHT = THUMB_HEIGHT + 46;

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function zoneOf(distance: number) {
  return ZONE_EDGES.filter((edge) => distance >= edge).length;
}

function clock(seconds: number) {
  const whole = Math.floor(seconds);
  const mm = String(Math.floor(whole / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function mix(a: number[], b: number[], t: number) {
  const [r, g, bl] = a.map((value, i) =>
    Math.round(value + (b[i] - value) * t),
  );
  return `rgb(${r} ${g} ${bl})`;
}

// 장면이 장마다 끊기지 않게, 이웃한 장의 색을 장 경계 앞뒤로 섞는다.
function skyOf(time: number) {
  const position = Math.min(time / CHAPTER_SECONDS, CHAPTERS.length - 1e-6);
  const index = Math.floor(position);
  const next = CHAPTERS[Math.min(index + 1, CHAPTERS.length - 1)];
  const blend = Math.max(0, (position - index - 0.7) / 0.3);
  const current = CHAPTERS[index];
  return {
    top: mix(current.top, next.top, blend),
    bottom: mix(current.bottom, next.bottom, blend),
    name: current.name,
    index,
  };
}

function hill(
  ctx: Ctx,
  rect: Rect,
  base: number,
  amplitude: number,
  phase: number,
  color: string,
) {
  ctx.beginPath();
  ctx.moveTo(rect.x, rect.y + rect.height);
  for (let i = 0; i <= 24; i += 1) {
    const u = i / 24;
    const wave =
      Math.sin(u * 5 + phase) * 0.6 + Math.sin(u * 11 + phase * 1.7) * 0.4;
    ctx.lineTo(
      rect.x + u * rect.width,
      rect.y + rect.height * base - wave * amplitude,
    );
  }
  ctx.lineTo(rect.x + rect.width, rect.y + rect.height);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

// 실제 영상 대신 시각에 따라 바뀌는 풍경을 그린다. 카메라가 오른쪽으로 흘러가듯 언덕이 겹마다 다른 빠르기로 움직인다.
function drawThumb(ctx: Ctx, rect: Rect, time: number) {
  const sky = skyOf(time);
  const night = sky.index >= 4;
  const gradient = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.height);
  gradient.addColorStop(0, sky.top);
  gradient.addColorStop(1, sky.bottom);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 8);
  ctx.clip();
  ctx.fillStyle = gradient;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  if (night) {
    ctx.fillStyle = 'rgb(255 255 255 / 0.8)';
    for (let i = 0; i < 18; i += 1) {
      const sx = (Math.sin(i * 91.7) * 0.5 + 0.5) * rect.width;
      const sy = (Math.sin(i * 37.3) * 0.5 + 0.5) * rect.height * 0.5;
      const twinkle = 0.6 + Math.sin(time * 3 + i) * 0.4;
      ctx.fillRect(rect.x + sx, rect.y + sy, twinkle * 1.6, twinkle * 1.6);
    }
  }
  const arc = (time % (DURATION / 2)) / (DURATION / 2);
  const sunX = rect.x + rect.width * (0.1 + arc * 0.8);
  const sunY = rect.y + rect.height * (0.62 - Math.sin(arc * Math.PI) * 0.45);
  ctx.beginPath();
  ctx.arc(sunX, sunY, night ? 7 : 10, 0, Math.PI * 2);
  ctx.fillStyle = night ? '#f4f1e6' : '#fff4d6';
  ctx.fill();
  hill(ctx, rect, 0.68, 8, time * 0.08, 'rgb(22 22 26 / 0.22)');
  hill(ctx, rect, 0.8, 7, time * 0.2 + 2, 'rgb(22 22 26 / 0.4)');
  hill(ctx, rect, 0.92, 5, time * 0.45 + 4, 'rgb(22 22 26 / 0.7)');
  const chapter = `${sky.index + 1}장 ${sky.name}`;
  ctx.font = '600 11px system-ui, sans-serif';
  const badge = ctx.measureText(chapter).width + 14;
  ctx.fillStyle = 'rgb(0 0 0 / 0.35)';
  ctx.beginPath();
  ctx.roundRect(rect.x + 6, rect.y + 6, badge, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(chapter, rect.x + 6 + badge / 2, rect.y + 15.5);
  ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgb(255 255 255 / 0.85)';
  ctx.fillText(
    `프레임 ${Math.floor(time * FPS)}`,
    rect.x + rect.width - 8,
    rect.y + rect.height - 10,
  );
  ctx.restore();
}

function drawGuides(
  ctx: Ctx,
  size: ViewContext,
  data: ScrubberData,
  alpha: number,
) {
  const { track, zone } = data;
  const center = track.y + track.height / 2;
  const half = track.height / 2;
  const bands = [0, ...ZONE_EDGES, Math.max(size.height, 400)];
  ctx.save();
  ctx.globalAlpha = alpha;
  if (zone > 0) {
    const near = half + bands[zone];
    const far = half + bands[zone + 1];
    ctx.fillStyle = ACCENT_SOFT;
    ctx.fillRect(0, center - far, size.width, far - near);
    ctx.fillRect(0, center + near, size.width, far - near);
  }
  ctx.strokeStyle = palette.line;
  ctx.setLineDash([4, 6]);
  ctx.lineWidth = 1;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ZONE_EDGES.forEach((edge, i) => {
    for (const sign of [-1, 1]) {
      const y = center + sign * (half + edge);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size.width, y);
      ctx.stroke();
      ctx.fillStyle = i + 1 === zone ? palette.accent : palette.muted;
      ctx.fillText(
        ZONES[i + 1].label.split(' ')[0],
        size.width - 12,
        sign < 0 ? y - 4 : y + 16,
      );
    }
  });
  ctx.restore();
}

function drawTrack(ctx: Ctx, data: ScrubberData, lift: number) {
  const { track, time } = data;
  const center = track.y + track.height / 2;
  const bar = 6 + lift * 4;
  const gap = 3;
  const head = track.x + (time / DURATION) * track.width;
  const segment = track.width / CHAPTERS.length;
  CHAPTERS.forEach((_, i) => {
    const x = track.x + i * segment + (i === 0 ? 0 : gap / 2);
    const width =
      segment - (i === 0 || i === CHAPTERS.length - 1 ? gap / 2 : gap);
    ctx.fillStyle = palette.line;
    ctx.beginPath();
    ctx.roundRect(x, center - bar / 2, width, bar, bar / 2);
    ctx.fill();
    const played = Math.max(0, Math.min(width, head - x));
    if (played > 0) {
      ctx.fillStyle = palette.ink;
      ctx.beginPath();
      ctx.roundRect(x, center - bar / 2, played, bar, bar / 2);
      ctx.fill();
    }
  });
  ctx.beginPath();
  ctx.arc(head, center, 8 + lift * 4, 0, Math.PI * 2);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = palette.deep;
  ctx.stroke();
  ctx.fillStyle = palette.muted;
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${clock(time)} / ${clock(DURATION)}`,
    track.x,
    track.y + track.height + 10,
  );
  return head;
}

function drawFinger(ctx: Ctx, finger: Point, head: number, center: number) {
  ctx.save();
  ctx.strokeStyle = palette.accent;
  ctx.globalAlpha = 0.5;
  ctx.setLineDash([2, 4]);
  ctx.beginPath();
  ctx.moveTo(head, center);
  ctx.lineTo(finger.x, finger.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(finger.x, finger.y, 14, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawBubble(
  ctx: Ctx,
  size: ViewContext,
  data: ScrubberData,
  head: number,
  alpha: number,
) {
  const { track, time, zone } = data;
  const rise = (1 - alpha) * 10;
  const bottom = track.y - 10 + rise;
  const top = bottom - BUBBLE_HEIGHT;
  const left = Math.max(
    8,
    Math.min(size.width - BUBBLE_WIDTH - 8, head - BUBBLE_WIDTH / 2),
  );
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = BUBBLE_SHADOW;
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = palette.surface2;
  ctx.beginPath();
  ctx.roundRect(left, top, BUBBLE_WIDTH, BUBBLE_HEIGHT, 14);
  ctx.moveTo(head - 7, bottom);
  ctx.lineTo(head, bottom + 7);
  ctx.lineTo(head + 7, bottom);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  drawThumb(
    ctx,
    { x: left + 8, y: top + 8, width: BUBBLE_WIDTH - 16, height: THUMB_HEIGHT },
    time,
  );
  const row = top + THUMB_HEIGHT + 27;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink;
  ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(clock(time), left + 12, row);
  const label = ZONES[zone].label;
  ctx.font = '700 11px system-ui, sans-serif';
  const pill = ctx.measureText(label).width + 16;
  ctx.fillStyle = zone > 0 ? palette.accent : palette.line;
  ctx.beginPath();
  ctx.roundRect(left + BUBBLE_WIDTH - 10 - pill, row - 11, pill, 22, 11);
  ctx.fill();
  ctx.fillStyle = zone > 0 ? palette.on : palette.ink;
  ctx.textAlign = 'center';
  ctx.fillText(label, left + BUBBLE_WIDTH - 10 - pill / 2, row + 0.5);
  ctx.restore();
}

// 누르는 동안 미리보기 말풍선과 세밀도 안내선을 띄우고, 손을 떼면 서서히 감춘다.
const view = defineView<
  { ctx: Ctx; size: ViewContext; alpha: number; lastAt: number },
  ScrubberData
>({
  setup(context) {
    return { ctx: contextOf(context), size: context, alpha: 0, lastAt: 0 };
  },
  frame(state, { now, data }) {
    const { ctx, size } = state;
    if (!data) {
      return false;
    }
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    const target = data.finger ? 1 : 0;
    state.lastAt = now;
    state.alpha += (target - state.alpha) * Math.min(1, dt * 14);
    if (Math.abs(target - state.alpha) < 0.01) {
      state.alpha = target;
    }
    ctx.clearRect(0, 0, size.width, size.height);
    drawGuides(ctx, size, data, state.alpha);
    const head = drawTrack(ctx, data, state.alpha);
    if (data.finger) {
      drawFinger(ctx, data.finger, head, data.track.y + data.track.height / 2);
    }
    if (state.alpha > 0) {
      drawBubble(ctx, size, data, head, state.alpha);
    }
    return state.alpha !== target;
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { DURATION, ZONE_EDGES, ZONES, clock, view, zoneOf };
export type { ScrubberData };
