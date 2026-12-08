import type { Frame } from '../drivers/Driver';

interface ViewContext {
  // 메인 스레드에서는 HTMLCanvasElement, 워커에서는 OffscreenCanvas다.
  canvas: HTMLCanvasElement | OffscreenCanvas;
  // CSS 픽셀 크기다. 캔버스의 픽셀 크기는 이 값에 dpr을 곱한 값으로 맞춰 둔다.
  width: number;
  height: number;
  dpr: number;
}

interface ViewFrame<Data = unknown> {
  now: number;
  // 그룹 이름을 키로, 이번 프레임에 온 그 그룹의 프레임이다. 프레임이 오지 않은 그룹은 없다.
  frames: Record<string, Frame>;
  // 마지막으로 post()한 값이다.
  data: Data | undefined;
}

// 그리기 모듈이다. 메인 스레드와 워커에서 같은 코드가 돈다.
// frame이 true를 돌려주면 입력이 없어도 다음 프레임에 다시 부른다.
interface ViewSpec<State = unknown, Data = unknown> {
  setup(context: ViewContext): State;
  frame(state: State, frame: ViewFrame<Data>): boolean | void;
}

type ViewMessage =
  | {
      type: 'setup';
      canvas: OffscreenCanvas;
      width: number;
      height: number;
      dpr: number;
    }
  | { type: 'frame'; frame: ViewFrame };

interface ViewReply {
  type: 'continue';
  value: boolean;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
}

// 타입을 추론하게 돕는 함수다. 받은 값을 그대로 돌려준다.
function defineView<State, Data = unknown>(spec: ViewSpec<State, Data>) {
  return spec;
}

// 워커 파일에서 부른다. 메인 스레드가 보내는 메시지를 그리기 모듈에 잇는다.
function serveView<State, Data>(
  spec: ViewSpec<State, Data>,
  scope: WorkerScope = self as unknown as WorkerScope,
) {
  let ready: { state: State } | null = null;
  scope.onmessage = ({ data }: MessageEvent<ViewMessage>) => {
    if (data.type === 'setup') {
      const { canvas, width, height, dpr } = data;
      ready = { state: spec.setup({ canvas, width, height, dpr }) };
      return;
    }
    if (ready) {
      const frame = data.frame as ViewFrame<Data>;
      const value = spec.frame(ready.state, frame) === true;
      scope.postMessage({ type: 'continue', value } satisfies ViewReply);
    }
  };
}

export { defineView, serveView };
export type {
  ViewContext,
  ViewFrame,
  ViewMessage,
  ViewReply,
  ViewSpec,
  WorkerScope,
};
