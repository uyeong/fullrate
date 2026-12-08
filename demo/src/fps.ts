import { palette } from './palette';

import type { ViewContext, ViewSpec } from 'fullrate';

interface FpsState<State> {
  inner: State;
  ctx: CanvasRenderingContext2D | null;
  size: ViewContext;
  stamps: number[];
}

interface FpsOptions {
  // 배지를 놓을 모서리다. 바텀 시트처럼 캔버스 아래쪽을 DOM이 덮는 쇼케이스는 오른쪽 위에 둔다.
  corner?: 'bottom-left' | 'top-right';
}

const WINDOW_MS = 1000;
const FONT = '600 12px Pretendard, -apple-system, system-ui, sans-serif';

// 데모 계기판이다. 그리기 모듈이 직전 1초 동안 그린 횟수를 그 캔버스의 모서리에 함께 그린다.
// 숫자가 측정하는 바로 그 경로(워커의 OffscreenCanvas나 메인 스레드 캔버스)로 그려지므로,
// 메인 스레드의 렌더링을 60FPS로 묶는 WebKit에서도 숫자가 실제 그리기 빠르기로 바뀐다.
// 웹에는 화면에 실제로 나온 프레임을 알려 주는 API가 없으므로, 이 숫자는 그린 횟수다.
function withFps<State, Data>(
  view: ViewSpec<State, Data>,
  { corner = 'bottom-left' }: FpsOptions = {},
): ViewSpec<FpsState<State>, Data> {
  const badge = ({ ctx, size, stamps }: FpsState<State>) => {
    if (!ctx) {
      return;
    }
    const label = `그리기 ${stamps.length}/s`;
    ctx.save();
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.font = FONT;
    // 배지는 가장 넓은 숫자에 맞춘 불투명한 상자다. 지우지 않고 덧그리는 캔버스에서도 이전 숫자를 그대로 덮고,
    // 지울 때처럼 그림에 네모난 구멍을 내지 않는다.
    const width = Math.ceil(ctx.measureText('그리기 000/s').width) + 20;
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
      badge(state);
      return result;
    },
    resize(state: FpsState<State>, context) {
      view.resize?.(state.inner, context);
      state.size = context;
    },
  };
}

export { withFps };
