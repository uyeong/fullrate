import type { ControllerId, Frame, Rect, ScrollFrame } from '../drivers/Driver';

/** `Message` is the type of values sent with `emit()`. It is declared on the drawing module and checked by `view.onMessage`. */
interface ViewContext<Message = unknown> {
  /** `HTMLCanvasElement` on the main thread, `OffscreenCanvas` in a worker. */
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Size in CSS pixels. The canvas pixel size is kept at this value multiplied by `dpr`. */
  width: number;
  /** Height in CSS pixels. */
  height: number;
  /** Device pixel ratio. */
  dpr: number;
  /** Sends a value to the main thread, which receives it with `view.onMessage`. The value is copied; throws a `TypeError` if it can't be structured-cloned. */
  emit(message: Message): void;
}

/** All positions the drawing module receives (`point`, `rect`, `layout`) are relative to the canvas, in CSS pixels. */
interface ViewFrame<Data = unknown> {
  /** Frame time in ms, on the main thread's `performance.now()` clock even in a worker. Use it instead of the worker's own clock. */
  now: number;
  /**
   * Keyed by group name, and always includes every group.
   * Without input this frame, `events` is empty and `pointer` keeps its last value (`null` when nothing is pressed).
   */
  frames: Record<string, Frame>;
  /** Element bounds keyed by group name and element `id`. Re-measured when an element resizes, the page scrolls, or on press. */
  layout: Record<string, Record<ControllerId, Rect>>;
  /** Position keyed by scroll area name. Always holds the current position, even when not scrolling. */
  scrolls: Record<string, ScrollFrame>;
  /** The value last sent with `post()`. It is copied when sent, so changing the original object afterwards has no effect. */
  data: Data | undefined;
}

/**
 * A drawing module. The same code runs on the main thread and in a worker.
 * If `frame` returns `true`, it is called again on the next frame even without input.
 * When the canvas resizes, its pixel size is updated, `resize` is called, and then `frame` is called once more.
 */
interface ViewSpec<State = unknown, Data = unknown, Message = unknown> {
  /** Called once before the first draw. Create and return the state object, such as the 2D context. */
  setup(context: ViewContext<Message>): State;
  /** Called to draw: once after `setup`, then on input, on `post()`, and after a resize. Return `true` to be called again on the next frame. */
  frame(state: State, frame: ViewFrame<Data>): boolean | void;
  /** Called after the canvas resizes, with its pixel size already updated. Set the transform again here, because resizing resets it. */
  resize?(state: State, context: ViewContext<Message>): void;
  /**
   * Called once when drawing stops: when the `Fullrate` is destroyed or `setView()` replaces the drawing target.
   * In a worker, the worker is terminated after this is called. Values sent with `emit()` here aren't delivered, because drawing has already stopped. If it throws, fullrate logs the error and still finishes tearing down.
   */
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

/** The worker's global scope. Only needed to pass a different scope to `serveView()`, for example in tests. */
interface WorkerScope {
  /** Receives messages from the main thread. */
  onmessage: ((event: MessageEvent) => void) | null;
  /** Sends a message to the main thread. */
  postMessage(message: unknown): void;
}

/** Helps TypeScript infer the drawing module's types. Returns its argument unchanged. */
function defineView<State, Data = unknown, Message = unknown>(
  spec: ViewSpec<State, Data, Message>,
) {
  return spec;
}

function notCloneable(where: string, cause: unknown) {
  return new TypeError(
    `${where} must be structured-cloneable, such as plain objects, arrays, and numbers. Functions and DOM elements can't be sent.`,
    { cause },
  );
}

// 한 프레임에서 던진 오류로 그리기를 멈추지 않는다. 다음 입력이나 post()가 오면 다시 그린다.
function drawFrame<State, Data>(
  spec: ViewSpec<State, Data>,
  state: State,
  frame: ViewFrame<Data>,
) {
  try {
    return spec.frame(state, frame) === true;
  } catch (error) {
    console.error("fullrate: the drawing module's frame() threw.", error);
    return false;
  }
}

function fit(canvas: HTMLCanvasElement | OffscreenCanvas, size: ViewSize) {
  canvas.width = Math.round(size.width * size.dpr);
  canvas.height = Math.round(size.height * size.dpr);
}

/**
 * Call this in the worker file to serve a drawing module.
 * `scope` defaults to the worker's global `self`.
 */
function serveView<State, Data, Message>(
  spec: ViewSpec<State, Data, Message>,
  scope: WorkerScope = self as unknown as WorkerScope,
) {
  let ready: { state: State; canvas: OffscreenCanvas } | null = null;
  const emit = (value: unknown) => {
    try {
      scope.postMessage({ type: 'message', value } satisfies ViewReply);
    } catch (error) {
      throw notCloneable('Values passed to emit()', error);
    }
  };
  scope.onmessage = ({ data }: MessageEvent<ViewMessage>) => {
    if (data.type === 'setup') {
      const { canvas, width, height, dpr } = data;
      try {
        ready = {
          state: spec.setup({ canvas, width, height, dpr, emit }),
          canvas,
        };
      } catch (error) {
        console.error(
          "fullrate: the drawing module's setup() threw, so nothing will be drawn.",
          error,
        );
      }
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
      try {
        if (ready) {
          spec.destroy?.(ready.state);
        }
      } catch (error) {
        console.error("fullrate: the drawing module's destroy() threw.", error);
      }
      ready = null;
      scope.postMessage({ type: 'destroyed' } satisfies ViewReply);
      return;
    }
    if (ready && data.type === 'frame') {
      const frame = data.frame as ViewFrame<Data>;
      const value = drawFrame(spec, ready.state, frame);
      scope.postMessage({ type: 'continue', value } satisfies ViewReply);
    }
  };
}

export { defineView, drawFrame, fit, notCloneable, serveView };
export type {
  ViewContext,
  ViewFrame,
  ViewMessage,
  ViewReply,
  ViewSize,
  ViewSpec,
  WorkerScope,
};
