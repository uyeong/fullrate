import { fit, guarded, notCloneable } from './spec';
import {
  assertFunction,
  assertInstance,
  assertObject,
  shown,
  warnUnknown,
} from '../config/config';

import type {
  ViewFrame,
  ViewMessage,
  ViewReply,
  ViewSize,
  ViewSpec,
} from './spec';
import type { FrameClock } from '../core/clock';
import type {
  ControllerId,
  Frame,
  FullrateEvent,
  GroupHandle,
  Point,
  Rect,
  ScrollFrame,
  ScrollHandle,
} from '../drivers/Driver';

/** Drawing settings, in the shape of both `view` and `setView(view)`. */
interface ViewConfig<Data = unknown, Message = unknown> {
  /** The canvas to draw on. Use a new canvas element when replacing a canvas that was drawn in a worker. */
  canvas: HTMLCanvasElement;
  /**
   * Loads the drawing module when drawing on the main thread. Example: `async () => (await import('./draw')).view`
   * If it rejects, fullrate logs the error to the console and draws nothing.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load: () => Promise<ViewSpec<any, Data, Message>>;
  /**
   * Creates the worker when drawing in a worker. The worker file calls `serveView()`.
   * Bundlers only emit the worker file when `new URL(..., import.meta.url)` appears literally in your code, so the app creates the worker itself.
   */
  worker?: () => Worker;
  /** Receives values the drawing module sends with `context.emit()`, typed by the drawing module's `Message`. */
  onMessage?: (message: NoInfer<Message>) => void;
  /**
   * `data` passed for the first draw. Same as `post()`, and copied when declared.
   * The type comes from the drawing module returned by `load`; this value is only checked against it.
   */
  data?: NoInfer<Data>;
}

interface Renderer {
  size: ViewSize;
  frame(frame: ViewFrame): void;
  resize(size: ViewSize): void;
  destroy(): void;
}

interface Channel {
  onContinue: (value: boolean) => void;
  onMessage: (message: unknown) => void;
}

interface Watched {
  group: GroupHandle;
  stop: () => void;
  pending: Frame | null;
  last: Pick<Frame, 'pointer' | 'pinch'>;
}

interface WatchedScroll {
  scroll: ScrollHandle;
  stop: () => void;
  pending: ScrollFrame | null;
}

type Layout = ViewFrame['layout'];

function measure(canvas: HTMLCanvasElement): ViewSize {
  const { width, height } = canvas.getBoundingClientRect();
  return { width, height, dpr: window.devicePixelRatio || 1 };
}

function sameSize(a: ViewSize, b: ViewSize) {
  return a.width === b.width && a.height === b.height && a.dpr === b.dpr;
}

function merge(previous: Frame | null, next: Frame): Frame {
  return previous
    ? { ...next, events: [...previous.events, ...next.events] }
    : next;
}

function shiftPoint(point: Point, origin: Point): Point {
  return { x: point.x - origin.x, y: point.y - origin.y };
}

function shiftRect(rect: Rect, origin: Point): Rect {
  return { ...rect, x: rect.x - origin.x, y: rect.y - origin.y };
}

// 입력은 뷰포트 기준이고, 그리기 모듈은 캔버스 기준으로 그린다.
function toCanvas(frame: Frame, origin: Point): Frame {
  const events = frame.events.map((event): FullrateEvent => ({
    ...event,
    point: shiftPoint(event.point, origin),
    rect: shiftRect(event.rect, origin),
  }));
  const pointer = frame.pointer && {
    ...frame.pointer,
    point: shiftPoint(frame.pointer.point, origin),
    rect: shiftRect(frame.pointer.rect, origin),
  };
  const pinch = frame.pinch && {
    ...frame.pinch,
    origin: shiftPoint(frame.pinch.origin, origin),
    center: shiftPoint(frame.pinch.center, origin),
  };
  return { ...frame, events, pointer, pinch };
}

async function mainRenderer(
  config: ViewConfig,
  channel: Channel,
  cancelled: () => boolean,
): Promise<Renderer | null> {
  const { canvas } = config;
  let spec: ViewSpec;
  try {
    spec = await config.load();
  } catch (error) {
    console.error(
      'fullrate: view.load() failed, so nothing will be drawn.',
      error,
    );
    return null;
  }
  if (cancelled()) {
    return null;
  }
  const given: unknown = spec;
  if (
    typeof given !== 'object' ||
    given === null ||
    typeof (given as ViewSpec).setup !== 'function' ||
    typeof (given as ViewSpec).frame !== 'function'
  ) {
    console.error(
      `fullrate: view.load() must resolve to a drawing module from defineView(), but got ${shown(given)}. Check the name you export and import.`,
    );
    return null;
  }
  // 워커 경로와 같게, 보낸 값은 다음 태스크 전에 따로 전한다.
  const emit = (message: unknown) => {
    let copy: unknown;
    try {
      copy = structuredClone(message);
    } catch (error) {
      throw notCloneable('Values passed to emit()', error);
    }
    queueMicrotask(() => channel.onMessage(copy));
  };
  // 모듈을 가져오는 동안 크기가 바뀌었을 수 있으므로, 가져온 뒤에 잰다.
  const size = measure(canvas);
  fit(canvas, size);
  const state = spec.setup({ canvas, ...size, emit });
  const renderer: Renderer = {
    size,
    // 워커 경로처럼 프레임마다 복사본을 넘겨, 그리기 모듈이 고친 값이 layout이나 data에 남지 않게 한다.
    frame: (frame) =>
      channel.onContinue(
        guarded('frame', () => spec.frame(state, structuredClone(frame))) ===
          true,
      ),
    resize(next) {
      renderer.size = next;
      fit(canvas, next);
      guarded('resize', () => spec.resize?.(state, { canvas, ...next, emit }));
    },
    destroy: () => spec.destroy?.(state),
  };
  return renderer;
}

// 워커의 OffscreenCanvas는 메인 스레드의 렌더링 과정을 기다리지 않고 화면에 나온다.
// 그래서 렌더링 업데이트를 60FPS로 묶는 WebKit에서도 120FPS로 그릴 수 있다.
// 브라우저는 OffscreenCanvas로 넘긴 캔버스의 크기를 바꾸거나 다시 넘기지 못하게 한다.
const handedOff = new WeakSet<HTMLCanvasElement>();
// 워커가 serveView를 부르지 못했으면 destroyed를 알리지 않는다. 그때는 이만큼 기다린 뒤 끝낸다.
const DESTROY_WAIT_MS = 1000;

function copied(data: unknown) {
  try {
    return structuredClone(data);
  } catch (error) {
    throw notCloneable('Values passed to post() and view.data', error);
  }
}

function assertViewable(config: ViewConfig) {
  assertObject('view', config);
  assertInstance(
    config.canvas,
    HTMLCanvasElement,
    'a canvas element',
    'view.canvas',
  );
  assertFunction('view.load', config.load);
  for (const name of ['worker', 'onMessage'] as const) {
    if (config[name] !== undefined) {
      assertFunction(`view.${name}`, config[name]);
    }
  }
  if (handedOff.has(config.canvas)) {
    throw new Error(
      "This canvas was handed to a worker and can't be drawn on again. Pass a new canvas element.",
    );
  }
  copied(config.data);
}

function workerRenderer(
  config: ViewConfig,
  createWorker: () => Worker,
  channel: Channel,
): Renderer {
  // 넘긴 뒤에는 원래 캔버스의 크기를 바꿀 수 없다. 그래서 넘기기 전에 맞추고, 그 뒤로는 워커가 맞춘다.
  const returned: unknown = createWorker();
  if (
    typeof returned !== 'object' ||
    returned === null ||
    typeof (returned as Worker).postMessage !== 'function'
  ) {
    throw new TypeError(
      `view.worker() must return a Worker, but got ${shown(returned)}.`,
    );
  }
  const worker = returned as Worker;
  const size = measure(config.canvas);
  fit(config.canvas, size);
  let canvas: OffscreenCanvas;
  try {
    canvas = config.canvas.transferControlToOffscreen();
  } catch (error) {
    worker.terminate();
    throw new Error(
      "This canvas can't be handed to a worker, for example because getContext() was already called on it. Pass a new canvas element.",
      { cause: error },
    );
  }
  handedOff.add(config.canvas);
  const post = (message: ViewMessage, transfer: Transferable[] = []) =>
    worker.postMessage(message, transfer);
  worker.onmessage = ({ data }: MessageEvent<ViewReply>) => {
    if (data.type === 'destroyed') {
      worker.terminate();
    } else if (data.type === 'continue') {
      channel.onContinue(data.value);
    } else {
      channel.onMessage(data.value);
    }
  };
  // 막지 않으면 브라우저가 같은 오류를 처리하지 않은 오류로 한 번 더 알린다.
  worker.onerror = (event) => {
    event.preventDefault();
    console.error(
      'fullrate: the drawing module threw in the worker.',
      event.error ?? event.message,
    );
  };
  post({ type: 'setup', canvas, ...size }, [canvas]);
  const renderer: Renderer = {
    size,
    frame: (frame) => post({ type: 'frame', frame }),
    resize(next) {
      renderer.size = next;
      post({ type: 'resize', ...next });
    },
    // 그리기 모듈의 destroy는 워커 안에서 호출해야 하므로, 워커가 마쳤다고 알리면 그때 끝낸다.
    destroy() {
      post({ type: 'destroy' });
      setTimeout(() => worker.terminate(), DESTROY_WAIT_MS);
    },
  };
  return renderer;
}

class ViewHost {
  readonly #clock: FrameClock;
  readonly #canvas: HTMLCanvasElement;
  readonly #watched = new Map<string, Watched>();
  readonly #scrolls = new Map<string, WatchedScroll>();
  readonly #observers: ResizeObserver[] = [];
  readonly #onMessage: ((message: unknown) => void) | undefined;
  #renderer: Renderer | null = null;
  #data: unknown;
  #origin: Point = { x: 0, y: 0 };
  #layout: Layout = {};
  #measured = false;
  #dirty = true;
  #queued = false;
  #destroyed = false;
  #unsubscribe: (() => void) | null = null;
  #layoutObserver: ResizeObserver | null = null;
  #observed = new Set<Element>();

  constructor(config: ViewConfig, clock: FrameClock, useWorker: boolean) {
    const channel: Channel = {
      onContinue: (value) => this.#continue(value),
      onMessage: (message) => {
        if (!this.#destroyed) {
          this.#onMessage?.(message);
        }
      },
    };
    warnUnknown(
      config,
      ['canvas', 'load', 'worker', 'onMessage', 'data'],
      'view',
    );
    this.#clock = clock;
    this.#canvas = config.canvas;
    this.#onMessage = config.onMessage;
    this.#data = copied(config.data);
    if (useWorker && config.worker) {
      this.#renderer = workerRenderer(config, config.worker, channel);
    }
    this.#observe(config.canvas);
    window.addEventListener('scroll', this.#stale, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', this.#invalidate);
    if (this.#renderer) {
      this.#request();
      return;
    }
    mainRenderer(config, channel, () => this.#destroyed).then(
      (renderer) => {
        this.#renderer = renderer;
        this.#request();
      },
      (error: unknown) => {
        console.error(
          "fullrate: the drawing module's setup() threw, so nothing will be drawn.",
          error,
        );
      },
    );
  }

  watch(name: string, group: GroupHandle) {
    const watched: Watched = {
      group,
      stop: () => {},
      pending: null,
      last: { pointer: null, pinch: null },
    };
    const stopFrames = group.onFrame((frame) => {
      watched.pending = merge(watched.pending, frame);
      // 누를 때는 요소가 옮겨 갔을 수 있으므로 영역을 다시 잰다.
      if (frame.events.some((event) => event.kind === 'pressed')) {
        this.#measured = false;
      }
      this.#request();
    });
    const stopMembers = group.onMembersChange(this.#invalidate);
    watched.stop = () => {
      stopFrames();
      stopMembers();
    };
    this.#watched.set(name, watched);
    this.#measured = false;
    this.#request();
  }

  unwatch(name: string) {
    this.#watched.get(name)?.stop();
    this.#watched.delete(name);
    this.#invalidate();
  }

  watchScroll(name: string, scroll: ScrollHandle) {
    const watched: WatchedScroll = { scroll, stop: () => {}, pending: null };
    watched.stop = scroll.onFrame((frame) => {
      watched.pending = frame;
      this.#request();
    });
    this.#scrolls.set(name, watched);
    this.#request();
  }

  unwatchScroll(name: string) {
    this.#scrolls.get(name)?.stop();
    this.#scrolls.delete(name);
    this.#request();
  }

  post(data: unknown) {
    // 워커로 보낼 때와 같게, 메인 스레드에서도 보낸 순간의 값을 복제해 둔다.
    this.#data = copied(data);
    this.#request();
  }

  destroy() {
    this.#destroyed = true;
    for (const observer of this.#observers) {
      observer.disconnect();
    }
    window.removeEventListener('scroll', this.#stale, { capture: true });
    window.removeEventListener('resize', this.#invalidate);
    for (const { stop } of [
      ...this.#watched.values(),
      ...this.#scrolls.values(),
    ]) {
      stop();
    }
    this.#watched.clear();
    this.#scrolls.clear();
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    try {
      this.#renderer?.destroy();
    } catch (error) {
      console.error("fullrate: the drawing module's destroy() threw.", error);
    }
    this.#renderer = null;
  }

  // 화면이 스크롤되면 요소의 뷰포트 위치만 바뀌고 캔버스 기준 영역은 그대로다. 그래서 다음에 그릴 때 다시 재기만 한다.
  // scroll 드라이버의 오버레이도 스크롤되므로, 여기서 그리기를 일으키면 입력 프레임과 별도로 한 번씩 더 그린다.
  #stale = () => {
    this.#measured = false;
  };

  #invalidate = () => {
    this.#measured = false;
    this.#request();
  };

  // ResizeObserver는 관찰을 시작할 때도 한 번 알린다. 크기가 그대로면 넘어간다.
  #observe(canvas: HTMLCanvasElement) {
    if (typeof ResizeObserver !== 'function') {
      return;
    }
    const observer = new ResizeObserver(() => {
      const size = measure(canvas);
      this.#measured = false;
      if (!this.#renderer || sameSize(size, this.#renderer.size)) {
        return;
      }
      this.#renderer.resize(size);
      this.#request();
    });
    this.#layoutObserver = new ResizeObserver(this.#invalidate);
    observer.observe(canvas);
    this.#observers.push(observer, this.#layoutObserver);
  }

  #measure() {
    const { x, y } = this.#canvas.getBoundingClientRect();
    const layout: Layout = {};
    const observed = new Set<Element>();
    this.#origin = { x, y };
    for (const [name, { group }] of this.#watched) {
      const rects: Record<ControllerId, Rect> = {};
      for (const { id, element } of group.members()) {
        const { width, height, left, top } = element.getBoundingClientRect();
        rects[id] = shiftRect({ x: left, y: top, width, height }, { x, y });
        this.#layoutObserver?.observe(element);
        observed.add(element);
      }
      layout[name] = rects;
    }
    for (const element of this.#observed) {
      if (!observed.has(element)) {
        this.#layoutObserver?.unobserve(element);
      }
    }
    this.#observed = observed;
    this.#layout = layout;
    this.#measured = true;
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
    if (!this.#renderer || !this.#dirty || this.#destroyed) {
      return;
    }
    if (!this.#measured) {
      this.#measure();
    }
    const now = this.#clock.now();
    const frames: Record<string, Frame> = {};
    for (const [name, watched] of this.#watched) {
      const frame = watched.pending ?? { now, events: [], ...watched.last };
      watched.pending = null;
      watched.last = { pointer: frame.pointer, pinch: frame.pinch };
      frames[name] = toCanvas(frame, this.#origin);
    }
    const scrolls: Record<string, ScrollFrame> = {};
    for (const [name, watched] of this.#scrolls) {
      scrolls[name] = watched.pending ?? watched.scroll.current(now);
      watched.pending = null;
    }
    this.#dirty = false;
    this.#renderer.frame({
      now,
      frames,
      layout: this.#layout,
      scrolls,
      data: this.#data,
    });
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

export { assertViewable, ViewHost };
export type { ViewConfig };
