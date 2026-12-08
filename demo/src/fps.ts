import { alpha, palette } from './palette';

import type { ViewContext, ViewSpec } from 'fullrate';

interface FpsState<State> {
  inner: State;
  ctx: CanvasRenderingContext2D | null;
  size: ViewContext;
  stamps: number[];
}

const WINDOW_MS = 1000;
const FONT = '600 12px Pretendard, -apple-system, system-ui, sans-serif';

// 데모 계기판이다. 그리기 모듈이 직전 1초 동안 그린 횟수를 그 캔버스의 왼쪽 아래에 함께 그린다.
// 숫자가 측정하는 바로 그 경로(워커의 OffscreenCanvas나 메인 스레드 캔버스)로 그려지므로,
// 메인 스레드의 렌더링을 60FPS로 묶는 WebKit에서도 숫자가 실제 그리기 빠르기로 바뀐다.
// 웹에는 화면에 실제로 나온 프레임을 알려 주는 API가 없으므로, 이 숫자는 그린 횟수다.
function withFps<State, Data>(
  view: ViewSpec<State, Data>,
): ViewSpec<FpsState<State>, Data> {
  const badge = ({ ctx, size, stamps }: FpsState<State>) => {
    if (!ctx) {
      return;
    }
    const label = `그리기 ${stamps.length}/s`;
    ctx.save();
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.font = FONT;
    const width = Math.ceil(ctx.measureText(label).width) + 20;
    const widest = Math.ceil(ctx.measureText('그리기 000/s').width) + 20;
    const y = size.height - 12 - 24;
    // 지우지 않고 덧그리는 캔버스도 있으므로, 가장 넓은 숫자 상자만큼 먼저 지워 이전 상자가 남지 않게 한다.
    ctx.clearRect(11, y - 1, widest + 2, 26);
    ctx.fillStyle = alpha(palette.deep, 0.85);
    ctx.beginPath();
    ctx.roundRect(12, y, width, 24, 12);
    ctx.fill();
    ctx.fillStyle = palette.ink;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, 22, y + 12);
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
