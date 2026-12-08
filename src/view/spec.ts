import type { ControllerId, Frame, Rect, ScrollFrame } from '../drivers/Driver';

interface ViewContext {
  // 메인 스레드에서는 HTMLCanvasElement, 워커에서는 OffscreenCanvas다.
  canvas: HTMLCanvasElement | OffscreenCanvas;
  // CSS 픽셀 크기다. 캔버스의 픽셀 크기는 이 값에 dpr을 곱한 값으로 맞춰 둔다.
  width: number;
  height: number;
  dpr: number;
  // 메인 스레드에 값을 보낸다. 메인 스레드는 view 설정의 onMessage로 받는다. 구조화 복제할 수 있는 값이어야 한다.
  emit(message: unknown): void;
}

// 그리기 모듈이 받는 위치(point, rect, layout)는 모두 캔버스 기준(CSS 픽셀)이다.
interface ViewFrame<Data = unknown> {
  now: number;
  // 그룹 이름을 키로 한 그룹의 프레임이다. 모든 그룹이 늘 들어 있다.
  // 이번 프레임에 입력이 없었으면 events는 비어 있고, pointer는 마지막 값이다(누르고 있지 않으면 null).
  frames: Record<string, Frame>;
  // 그룹 이름과 요소 id를 키로 한 요소의 영역이다. 요소 크기가 바뀌거나, 화면이 스크롤되거나, 누를 때 다시 잰다.
  layout: Record<string, Record<ControllerId, Rect>>;
  // 스크롤 영역 이름을 키로 한 위치다. 스크롤하지 않을 때도 지금 위치가 늘 들어 있다.
  scrolls: Record<string, ScrollFrame>;
  // 마지막으로 post()한 값이다. post할 때 복제하므로, 보낸 뒤 원래 객체를 고쳐도 바뀌지 않는다.
  data: Data | undefined;
}

// 그리기 모듈이다. 메인 스레드와 워커에서 같은 코드가 돈다.
// frame이 true를 돌려주면 입력이 없어도 다음 프레임에 다시 부른다.
// 캔버스 크기가 바뀌면 캔버스의 픽셀 크기를 다시 맞추고 resize를 부른 뒤, frame을 한 번 더 부른다.
interface ViewSpec<State = unknown, Data = unknown> {
  setup(context: ViewContext): State;
  frame(state: State, frame: ViewFrame<Data>): boolean | void;
  resize?(state: State, context: ViewContext): void;
  // 그리기를 멈출 때 한 번 부른다. Fullrate를 없애거나 setView()로 그리기 대상을 바꿀 때다.
  // 타이머처럼 그리기 모듈이 만든 것을 정리한다. 워커로 그릴 때는 이 함수를 부른 뒤 워커를 끝낸다.
  destroy?(state: State): void;
}

interface ViewSize {
  width: number;
  height: number;
  dpr: number;
}

type ViewMessage =
  | {
      type: 'setup';
      canvas: OffscreenCanvas;
      width: number;
      height: number;
      dpr: number;
    }
  | ({ type: 'resize' } & ViewSize)
  | { type: 'frame'; frame: ViewFrame }
  | { type: 'destroy' };

type ViewReply =
  | { type: 'continue'; value: boolean }
  | { type: 'message'; value: unknown }
  | { type: 'destroyed' };

interface WorkerScope {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
}

// 타입을 추론하게 돕는 함수다. 받은 값을 그대로 돌려준다.
function defineView<State, Data = unknown>(spec: ViewSpec<State, Data>) {
  return spec;
}

// 캔버스의 픽셀 크기를 CSS 크기와 dpr에 맞춘다.
function fit(canvas: HTMLCanvasElement | OffscreenCanvas, size: ViewSize) {
  canvas.width = Math.round(size.width * size.dpr);
  canvas.height = Math.round(size.height * size.dpr);
}

// 워커 파일에서 부른다. 메인 스레드가 보내는 메시지를 그리기 모듈에 잇는다.
function serveView<State, Data>(
  spec: ViewSpec<State, Data>,
  scope: WorkerScope = self as unknown as WorkerScope,
) {
  let ready: { state: State; canvas: OffscreenCanvas } | null = null;
  const emit = (value: unknown) =>
    scope.postMessage({ type: 'message', value } satisfies ViewReply);
  scope.onmessage = ({ data }: MessageEvent<ViewMessage>) => {
    if (data.type === 'setup') {
      const { canvas, width, height, dpr } = data;
      ready = {
        state: spec.setup({ canvas, width, height, dpr, emit }),
        canvas,
      };
      return;
    }
    if (ready && data.type === 'resize') {
      const { width, height, dpr } = data;
      fit(ready.canvas, data);
      spec.resize?.(ready.state, {
        canvas: ready.canvas,
        width,
        height,
        dpr,
        emit,
      });
      return;
    }
    if (data.type === 'destroy') {
      if (ready) {
        spec.destroy?.(ready.state);
      }
      ready = null;
      scope.postMessage({ type: 'destroyed' } satisfies ViewReply);
      return;
    }
    if (ready && data.type === 'frame') {
      const frame = data.frame as ViewFrame<Data>;
      const value = spec.frame(ready.state, frame) === true;
      scope.postMessage({ type: 'continue', value } satisfies ViewReply);
    }
  };
}

export { defineView, fit, serveView };
export type {
  ViewContext,
  ViewFrame,
  ViewMessage,
  ViewReply,
  ViewSize,
  ViewSpec,
  WorkerScope,
};
