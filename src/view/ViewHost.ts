import type { ViewFrame, ViewMessage, ViewReply, ViewSpec } from './spec';
import type { FrameClock } from '../core/clock';
import type { ControllerGroup, Frame } from '../drivers/Driver';

interface ViewConfig<Data = unknown> {
  canvas: HTMLCanvasElement;
  // 메인 스레드에서 그릴 때 그리기 모듈을 가져온다.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load: () => Promise<{ default: ViewSpec<any, Data> }>;
  // 워커에서 그릴 때 워커를 만든다. 워커 파일은 serveView()를 부른다.
  // 번들러는 new URL(..., import.meta.url)이 코드에 그대로 있어야 워커 파일을 만들므로, 앱이 직접 만든다.
  worker?: () => Worker;
}

interface Renderer {
  frame(frame: ViewFrame): void;
  destroy(): void;
}

type Continue = (value: boolean) => void;

function sizeOf(canvas: HTMLCanvasElement) {
  const { width, height } = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  return { width, height, dpr };
}

// 모듈을 가져오는 동안 그리기 대상이 바뀌었으면 setup을 부르지 않는다.
async function mainRenderer(
  config: ViewConfig,
  onContinue: Continue,
  cancelled: () => boolean,
): Promise<Renderer | null> {
  const size = sizeOf(config.canvas);
  const { default: spec } = await config.load();
  if (cancelled()) {
    return null;
  }
  const state = spec.setup({ canvas: config.canvas, ...size });
  return {
    frame: (frame) => onContinue(spec.frame(state, frame) === true),
    destroy: () => {},
  };
}

// 워커의 OffscreenCanvas는 메인 스레드의 렌더링 과정을 기다리지 않고 화면에 나온다.
// 그래서 렌더링 업데이트를 60FPS로 묶는 WebKit에서도 120FPS로 그릴 수 있다.
function workerRenderer(
  config: ViewConfig,
  createWorker: () => Worker,
  onContinue: Continue,
): Renderer {
  const size = sizeOf(config.canvas);
  const canvas = config.canvas.transferControlToOffscreen();
  const worker = createWorker();
  const post = (message: ViewMessage, transfer: Transferable[] = []) =>
    worker.postMessage(message, transfer);
  worker.onmessage = ({ data }: MessageEvent<ViewReply>) => {
    if (data.type === 'continue') {
      onContinue(data.value);
    }
  };
  post({ type: 'setup', canvas, ...size }, [canvas]);
  return {
    frame: (frame) => post({ type: 'frame', frame }),
    destroy: () => worker.terminate(),
  };
}

// 그룹의 프레임과 post()한 값을 모아, 한 프레임에 한 번 그리기 모듈을 부른다.
class ViewHost {
  readonly #clock: FrameClock;
  readonly #watched = new Map<string, () => void>();
  #renderer: Renderer | null = null;
  #frames: Record<string, Frame> = {};
  #data: unknown;
  #dirty = false;
  #queued = false;
  #destroyed = false;
  #unsubscribe: (() => void) | null = null;

  constructor(config: ViewConfig, clock: FrameClock, useWorker: boolean) {
    const onContinue = (value: boolean) => this.#continue(value);
    this.#clock = clock;
    if (useWorker && config.worker) {
      this.#renderer = workerRenderer(config, config.worker, onContinue);
      return;
    }
    void mainRenderer(config, onContinue, () => this.#destroyed).then(
      (renderer) => {
        this.#renderer = renderer;
        if (this.#dirty) {
          this.#request();
        }
      },
    );
  }

  watch(name: string, group: ControllerGroup) {
    const stop = group.onFrame((frame) => {
      this.#frames[name] = frame;
      this.#request();
    });
    this.#watched.set(name, stop);
  }

  // 그룹을 없애면 그 그룹의 구독도 함께 사라진다. 여기서는 그리기 쪽 기록만 지운다.
  unwatch(name: string) {
    this.#watched.delete(name);
    delete this.#frames[name];
  }

  post(data: unknown) {
    this.#data = data;
    this.#request();
  }

  destroy() {
    this.#destroyed = true;
    for (const stop of this.#watched.values()) {
      stop();
    }
    this.#watched.clear();
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#renderer?.destroy();
    this.#renderer = null;
  }

  // 같은 시각에 여러 그룹의 프레임이 오므로, 모두 모인 뒤에 한 번 그린다.
  #request() {
    this.#dirty = true;
    if (this.#queued || !this.#renderer) {
      return;
    }
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#draw();
    });
  }

  #draw() {
    if (!this.#renderer || !this.#dirty) {
      return;
    }
    const frames = this.#frames;
    this.#frames = {};
    this.#dirty = false;
    this.#renderer.frame({ now: this.#clock.now(), frames, data: this.#data });
  }

  #continue(value: boolean) {
    if (this.#destroyed) {
      return;
    }
    if (value && !this.#unsubscribe) {
      this.#unsubscribe = this.#clock.subscribe(() => this.#request());
    }
    if (!value) {
      this.#unsubscribe?.();
      this.#unsubscribe = null;
    }
  }
}

export { ViewHost };
export type { ViewConfig };
