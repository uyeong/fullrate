import { defineView } from 'fullrate';

import { palette } from './palette';

import type { Rect, ViewContext } from 'fullrate';

interface ModesData {
  // 고른 버튼의 id(모드 이름)와, 왼쪽부터 놓인 버튼의 id다.
  selected: string;
  order: string[];
}

interface ModesState {
  ctx: CanvasRenderingContext2D;
  size: ViewContext;
  // 선택 표시의 가운데 x다. 버튼 폭이 서로 달라, 왼쪽 끝 대신 가운데를 따라간다.
  center: number | null;
  velocity: number;
  start: number;
  lastAt: number;
}

const STIFFNESS = 520;
const DAMPING = 34;
const RADIUS = 7;
// 끝을 넘겨 끌 때 선택 표시가 줄어드는 최대 비율이다. 선택 표시는 묶음 밖으로 나가지 않는다.
const MAX_SQUASH = 0.25;

function contextOf({ canvas, dpr }: ViewContext) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function centerOf(rect: Rect) {
  return rect.x + rect.width / 2;
}

// 가운데 x에 놓인 선택 표시의 왼쪽과 폭을 구한다. 버튼 사이에서는 양옆 버튼의 폭을 섞고,
// 끝을 넘으면 바깥 끝을 묶음 끝에 붙인 채 넘은 거리만큼 줄인다.
function thumbAt(center: number, rects: Rect[]) {
  const first = rects[0] as Rect;
  const last = rects.at(-1) as Rect;
  if (center <= centerOf(first)) {
    const squash =
      Math.min((centerOf(first) - center) / first.width, 1) * MAX_SQUASH;
    return { left: first.x, width: first.width * (1 - squash) };
  }
  if (center >= centerOf(last)) {
    const squash =
      Math.min((center - centerOf(last)) / last.width, 1) * MAX_SQUASH;
    const width = last.width * (1 - squash);
    return { left: last.x + last.width - width, width };
  }
  const index = rects.findIndex(
    (rect, i) => center < centerOf(rects[i + 1] ?? rect),
  );
  const from = rects[index] as Rect;
  const to = rects[index + 1] as Rect;
  const t = (center - centerOf(from)) / (centerOf(to) - centerOf(from));
  const width = from.width + (to.width - from.width) * t;
  return { left: center - width / 2, width };
}

// 동작 방식 선택기의 선택 표시만 그린다. 글자는 DOM 버튼이 맡는다. 워커의 캔버스는 문서의 웹 글꼴을 쓰지 못하기 때문이다.
// 끄는 동안 선택 표시는 손가락을 따라가고, 손을 떼면 고른 버튼으로 스프링처럼 돌아간다.
const view = defineView<ModesState, ModesData>({
  setup(context) {
    return {
      ctx: contextOf(context),
      size: context,
      center: null,
      velocity: 0,
      start: 0,
      lastAt: 0,
    };
  },
  frame(state, { now, frames, layout, data }) {
    const { ctx, size } = state;
    const rects = (data?.order ?? []).flatMap((id) => layout.modes?.[id] ?? []);
    const selected = data ? layout.modes?.[data.selected] : undefined;
    const pointer = frames.modes?.pointer;
    if (!selected || rects.length === 0) {
      return false;
    }
    const target = centerOf(selected);
    state.center ??= target;
    for (const event of frames.modes?.events ?? []) {
      if (event.kind === 'pressed') {
        state.start = state.center;
      }
    }
    const dt = Math.min((now - (state.lastAt || now)) / 1000, 1 / 30);
    state.lastAt = now;
    if (pointer) {
      state.center = state.start + pointer.offset.x;
      state.velocity = pointer.velocity.x;
    } else {
      state.velocity +=
        ((target - state.center) * STIFFNESS - state.velocity * DAMPING) * dt;
      state.center += state.velocity * dt;
    }
    const { left, width } = thumbAt(state.center, rects);
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.beginPath();
    ctx.roundRect(
      left + 0.5,
      selected.y + 0.5,
      width - 1,
      selected.height - 1,
      RADIUS,
    );
    ctx.fillStyle = palette.surface2;
    ctx.fill();
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    const settled =
      Math.abs(target - state.center) < 0.3 && Math.abs(state.velocity) < 5;
    if (settled && !pointer) {
      state.center = target;
    }
    return !settled || Boolean(pointer);
  },
  resize(state, context) {
    state.ctx = contextOf(context);
    state.size = context;
  },
});

export { view };
export type { ModesData };
