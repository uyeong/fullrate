import { fit } from './spec';

import type {
  ViewFrame,
  ViewMessage,
  ViewReply,
  ViewSize,
  ViewSpec,
} from './spec';
import type { FrameClock } from '../core/clock';
import type { ControllerGroup, Frame } from '../drivers/Driver';

interface ViewConfig<Data = unknown> {
  canvas: HTMLCanvasElement;
  // 메인 스레드에서 그릴 때 그리기 모듈을 가져온다. 예: async () => (await import('./draw')).view
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load: () => Promise<ViewSpec<any, Data>>;
  // 워커에서 그릴 때 워커를 만든다. 워커 파일은 serveView()를 부른다.
  // 번들러는 new URL(..., import.meta.url)이 코드에 그대로 있어야 워커 파일을 만들므로, 앱이 직접 만든다.
  worker?: () => Worker;
}

interface Renderer {
  size: ViewSize;
  frame(frame: ViewFrame): void;
  resize(size: ViewSize): void;
  destroy(): void;
}

type Continue = (value: boolean) => void;

function measure(canvas: HTMLCanvasElement): ViewSize {
  const { width, height } = canvas.getBoundingClientRect();
  return { width, height, dpr: window.devicePixelRatio || 1 };
}

function sameSize(a: ViewSize, b: ViewSize) {
  return a.width === b.width && a.height === b.height && a.dpr === b.dpr;
}

// 모듈을 가져오는 동안 그리기 대상이 바뀌었으면 setup을 부르지 않는다.
async function mainRenderer(
  config: ViewConfig,
  onContinue: Continue,
  cancelled: () => boolean,
): Promise<Renderer | null> {
  const { canvas } = config;
  const spec = await config.load();
  if (cancelled()) {
    return null;
  }
  // 모듈을 가져오는 동안 크기가 바뀌었을 수 있으므로, 가져온 뒤에 잰다.
  const size = measure(canvas);
  fit(canvas, size);
  const state = spec.setup({ canvas, ...size });
  const renderer: Renderer = {
    size,
    frame: (frame) => onContinue(spec.frame(state, frame) === true),
    resize(next) {
      renderer.size = next;
      fit(canvas, next);
      spec.resize?.(state, { canvas, ...next });
    },
    destroy: () => {},
  };
  return renderer;
}

// 워커의 OffscreenCanvas는 메인 스레드의 렌더링 과정을 기다리지 않고 화면에 나온다.
// 그래서 렌더링 업데이트를 60FPS로 묶는 WebKit에서도 120FPS로 그릴 수 있다.
function workerRenderer(
  config: ViewConfig,
  createWorker: () => Worker,
  onContinue: Continue,
): Renderer {
  // 넘긴 뒤에는 원래 캔버스의 크기를 바꿀 수 없다. 그래서 넘기기 전에 맞추고, 그 뒤로는 워커가 맞춘다.
  const size = measure(config.canvas);
  fit(config.canvas, size);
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
  const renderer: Renderer = {
    size,
    frame: (frame) => post({ type: 'frame', frame }),
    resize(next) {
      renderer.size = next;
      post({ type: 'resize', ...next });
    },
    destroy: () => worker.terminate(),
  };
  return renderer;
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
  #observer: ResizeObserver | null = null;

  constructor(config: ViewConfig, clock: FrameClock, useWorker: boolean) {
    const onContinue = (value: boolean) => this.#continue(value);
    this.#clock = clock;
    this.#observe(config.canvas);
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
    this.#observer?.disconnect();
    this.#observer = null;
    for (const stop of this.#watched.values()) {
      stop();
    }
    this.#watched.clear();
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#renderer?.destroy();
    this.#renderer = null;
  }

  // ResizeObserver는 관찰을 시작할 때도 한 번 알린다. 크기가 그대로면 넘어간다.
  #observe(canvas: HTMLCanvasElement) {
    if (typeof ResizeObserver !== 'function') {
      return;
    }
    this.#observer = new ResizeObserver(() => {
      const size = measure(canvas);
      if (!this.#renderer || sameSize(size, this.#renderer.size)) {
        return;
      }
      this.#renderer.resize(size);
      this.#request();
    });
    this.#observer.observe(canvas);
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
