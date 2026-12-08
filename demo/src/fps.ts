import { palette } from './palette';

import type { ViewContext, ViewSpec } from 'fullrate';

interface FpsState<State> {
  inner: State;
  ctx: CanvasRenderingContext2D | null;
  size: ViewContext;
  stamps: number[];
}

// 워커는 언어 설정을 읽지 못하므로, 배지의 글자는 메인 스레드가 data로 보낸다.
interface FpsData {
  fps: string;
}

interface FpsOptions {
  corner?: 'bottom-left' | 'top-right';
}

const WINDOW_MS = 1000;
const FONT = '600 12px Pretendard, -apple-system, system-ui, sans-serif';

// 배지를 측정 대상인 바로 그 캔버스(워커의 OffscreenCanvas나 메인 스레드 캔버스)에 그려야,
// 메인 스레드의 렌더링을 60FPS로 묶는 WebKit에서도 숫자가 실제 그리기 빠르기를 따른다.
// 웹에는 화면에 실제로 나온 프레임을 알려 주는 API가 없으므로, 이 숫자는 그린 횟수다.
function withFps<State, Data>(
  view: ViewSpec<State, Data>,
  { corner = 'bottom-left' }: FpsOptions = {},
): ViewSpec<FpsState<State>, Data & FpsData> {
  const badge = ({ ctx, size, stamps }: FpsState<State>, name: string) => {
    if (!ctx) {
      return;
    }
    const label = `${name} ${stamps.length}/s`;
    ctx.save();
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.font = FONT;
    // 배지는 가장 넓은 숫자에 맞춘 불투명한 상자다. 지우지 않고 덧그리는 캔버스에서도 이전 숫자를 그대로 덮고,
    // 지울 때처럼 그림에 네모난 구멍을 내지 않는다.
    const width = Math.ceil(ctx.measureText(`${name} 000/s`).width) + 20;
    const top = corner === 'top-right';
    const x = top ? size.width - 12 - width : 12;
    const y = top ? 12 : size.height - 12 - 24;
    ctx.fillStyle = palette.deep;
    ctx.beginPath();
    ctx.roundRect(x, y, width, 24, 12);
    ctx.fill();
    ctx.fillStyle = palette.ink;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 10, y + 12);
    ctx.restore();
  };
  return {
    setup(context): FpsState<State> {
      return {
        inner: view.setup(context),
        ctx: context.canvas.getContext('2d') as CanvasRenderingContext2D | null,
        size: context,
        stamps: [],
      };
    },
    frame(state: FpsState<State>, frame) {
      const result = view.frame(state.inner, frame);
      state.stamps.push(frame.now);
      while ((state.stamps[0] ?? frame.now) <= frame.now - WINDOW_MS) {
        state.stamps.shift();
      }
      badge(state, frame.data?.fps ?? '');
      return result;
    },
    resize(state: FpsState<State>, context) {
      view.resize?.(state.inner, context);
      state.size = context;
    },
  };
}

export { withFps };
export type { FpsData };
