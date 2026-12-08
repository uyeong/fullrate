import type { DriverKind, ResolvedConfig } from '../config/config';
import type { FrameClock } from '../core/clock';

/** `'either'` locks to whichever axis moved more when the pointer first moves past `tapSlop`. The page doesn't scroll on the element on either axis; for UI inside a vertically scrolling page, use `'x'`. */
type Axis = 'x' | 'y' | 'both' | 'either';
/** The axis locked under `axis: 'either'`. */
type Lock = 'x' | 'y';
/** An element's `id`. Elements without an explicit `id` get their insertion order (a number). A number and a string that read the same, such as `0` and `'0'`, are the same id. */
type ControllerId = string | number;

/** A position or distance in CSS pixels. */
interface Point {
  /** Horizontal value. Right is positive. */
  x: number;
  /** Vertical value. Down is positive. */
  y: number;
}

/** Element position and size in CSS pixels, relative to the viewport. A plain object, so it can be sent to a worker as is. */
interface Rect {
  /** Left edge. */
  x: number;
  /** Top edge. */
  y: number;
  /** Width in CSS pixels. */
  width: number;
  /** Height in CSS pixels. */
  height: number;
}

/** An element with its own `id` or `axis`. */
interface ElementConfig {
  /** The element that receives input. */
  element: HTMLElement;
  /** Defaults to the insertion order in the group, starting at 0. */
  id?: ControllerId;
  /** Defaults to the group's `axis`. */
  axis?: Axis;
}

/** A bare element uses the default `id` and `axis`. Elements that don't render children, such as `canvas`, `img`, and `input`, aren't accepted. */
type ElementEntry = HTMLElement | ElementConfig;

/** Called with each frame. Register it with `onFrame` in a group's settings or with `group(name).onFrame()`. */
type FrameListener = (frame: Frame) => void;

/** Group settings that `group(name).configure()` can change. Changes take effect from the next `pressed` event. */
interface GroupSettings {
  /** Defaults to `'both'`. */
  axis?: Axis;
  /**
   * Defaults to `false`. When enabled, a second pointer on the group's elements is tracked as a pinch. The `scroll` driver reads pinches from touch events, so on iOS they update 60 times per second.
   * If the first pointer lifts first, the press ends with `released` and the remaining pointer isn't followed.
   */
  pinch?: boolean;
}

/** A group's settings, in the shape of both `groups[name]` and `addGroup(name, group)`. */
interface GroupConfig extends GroupSettings {
  /** Elements that receive input. */
  elements?: ElementEntry[];
  /** Called every frame while pressed, and for `idleMs` more after release. */
  onFrame?: FrameListener;
}

/**
 * Every event has the same fields, so the app doesn't need to remember the last value per event kind.
 * - point: Position relative to the viewport (`clientX`, `clientY`). Not limited by the axis.
 * - offset: Distance the pointer actually moved since the press, in CSS pixels. Right and down are positive.
 *   Unbounded regardless of element size, and may be fractional. Axes that don't accept input stay at 0.
 *   The `scroll` driver compensates for touch slop and edge bounce, so it reports the same values as the `pointer` driver.
 * - at: Input time in ms, on the `performance.now()` clock.
 * - rect: Element bounds measured at press time, relative to the viewport. Stays at the press-time value even if the element moves.
 */
interface EventBase {
  /** `id` of the pressed element. */
  id: ControllerId;
  /** Pointer position relative to the viewport. Not limited by the axis. */
  point: Point;
  /** Distance moved since the press, in CSS pixels. Axes that don't accept input stay at 0. */
  offset: Point;
  /** Input time in ms, on the `performance.now()` clock. */
  at: number;
  /** Element bounds measured at press time, relative to the viewport. */
  rect: Rect;
}

/**
 * `moved` fires whenever the pointer position changes, queued in time order. A frame can contain several, and none fire while the pointer is still.
 * `velocity` is in CSS pixels per second. It is close to 0 if the pointer stops before release.
 * `tap` tells whether the pointer was released within `tapSlop` without a second pointer touching any element of the group. After a drag, the element doesn't receive a `click`; it fires only on a tap.
 * Only pointer `click` events within 300ms after a drag are blocked. Keyboard-triggered `click` events (`detail` 0) are not.
 * If the release position differs from the last `moved`, a `moved` fires first, so the `offset` of `released` equals the last `moved`.
 * `cancelled` means the browser or another gesture took over the input. It carries the values up to that point.
 */
type FullrateEvent =
  | (EventBase & {
      /** The pointer was pressed on an element. */
      kind: 'pressed';
    })
  | (EventBase & {
      /** The pointer position changed. */
      kind: 'moved';
      /** Change in `offset` since the previous event. All `delta` values of `moved` sum to `offset`. */
      delta: Point;
    })
  | (EventBase & {
      /** The pointer was released. */
      kind: 'released';
      /** Velocity at release, in CSS pixels per second. */
      velocity: Point;
      /** The axis locked under `axis: 'either'`, or `null`. */
      lock: Lock | null;
      /** Released within `tapSlop` without a second pointer touching the group. The element receives a `click` only then. */
      tap: boolean;
    })
  | (EventBase & {
      /** The browser or another gesture took over the input. */
      kind: 'cancelled';
      /** Velocity up to that point, in CSS pixels per second. */
      velocity: Point;
      /** The axis locked under `axis: 'either'`, or `null`. */
      lock: Lock | null;
    });

/** The element being pressed, with the latest values. */
interface ActivePointer {
  /** `id` of the pressed element. */
  id: ControllerId;
  /** Latest pointer position relative to the viewport. */
  point: Point;
  /** Distance moved since the press, in CSS pixels. */
  offset: Point;
  /** Current velocity in CSS pixels per second. */
  velocity: Point;
  /** The axis locked under `axis: 'either'`. `null` before the slop is exceeded, or for other axes. */
  lock: Lock | null;
  /** Same value as the event's `rect`. */
  rect: Rect;
}

/** Positions are relative to the viewport. */
interface Pinch {
  /** Increments by 1 with each pinch. */
  id: number;
  /** Midpoint of the two pointers when the pinch started. */
  origin: Point;
  /** Current midpoint of the two pointers. */
  center: Point;
  /** Current distance between the two pointers divided by the distance when the pinch started. */
  scale: number;
}

/** What `onFrame` receives each frame. */
interface Frame {
  /** Frame time in ms, on the `performance.now()` clock. All groups of the same `Fullrate` receive the same value. */
  now: number;
  /** Events queued since the previous frame. Every event satisfies `at <= now`. */
  events: FullrateEvent[];
  /** `null` when nothing is pressed. */
  pointer: ActivePointer | null;
  /** Set only while two pointers are down on a group with `pinch` enabled. During a pinch, `pointer` keeps following the first pointer. */
  pinch: Pinch | null;
}

/** An element added to a group, with its `id`. */
interface Controller {
  /** The `id` given to the element, or its insertion order. */
  readonly id: ControllerId;
  /** The element that receives input. */
  readonly element: HTMLElement;
}

/**
 * Position of an existing scroll area. No overlay covers it, so native scrolling, snapping, momentum, and bounce stay intact.
 * `position` is `scrollLeft` and `scrollTop`, `max` is the farthest scrollable position, and `velocity` is in CSS pixels per second.
 */
interface ScrollFrame {
  /** Frame time in ms, on the same clock as groups. */
  now: number;
  /** `scrollLeft` and `scrollTop`. */
  position: Point;
  /** Scroll velocity in CSS pixels per second. */
  velocity: Point;
  /** The farthest scrollable position. */
  max: Point;
}

/** Called with each scroll frame. Register it with `onFrame` in a scroll area's settings or with `scroll(name).onFrame()`. */
type ScrollListener = (frame: ScrollFrame) => void;

/** A scroll area's settings, in the shape of both `scrolls[name]` and `addScroll(name, scroll)`. */
interface ScrollConfig {
  /** The scroll area whose position is read. */
  element: HTMLElement;
  /** Called every frame while scrolling, and for `idleMs` more after it stops. */
  onFrame?: ScrollListener;
}

/**
 * While the area scrolls, its position is read every frame on the same clock as groups, and reported for `idleMs` more after it stops.
 * Returned by `fullrate.scroll(name)` and `addScroll()`.
 * Its methods throw after the scroll area is removed or its `Fullrate` is destroyed.
 */
interface ScrollSource {
  /** The scroll area whose position is read. */
  readonly element: HTMLElement;
  /** Adds a frame listener. Call the returned function to remove it. */
  onFrame(listener: ScrollListener): () => void;
}

// 사용자는 removeScroll()로 없앤다.
interface ScrollHandle extends ScrollSource {
  // 그리기가 스크롤하지 않을 때도 위치를 넘길 때 쓴다.
  current(now: number): ScrollFrame;
  destroy(): void;
}

/**
 * A group reports events for one pointer at a time. Other pointers are ignored while one is pressed; only a group with `pinch` enabled tracks a second pointer as a pinch.
 * Methods take values in the same shape as the declaration (`GroupConfig`).
 * They throw after the group is removed or its `Fullrate` is destroyed.
 */
interface ControllerGroup {
  /** Adds an element. Throws if the element is already in the group, or another element has the same `id`. */
  add(entry: ElementEntry): Controller;
  /** Removes an element. Fires `cancelled` if it is being pressed. Throws if the element isn't in the group. */
  remove(element: HTMLElement): void;
  /** Changes `axis` or `pinch`. Takes effect from the next `pressed` event. Throws a `RangeError` for an unknown `axis`. */
  configure(settings: GroupSettings): void;
  /**
   * Adds a frame listener. It is called at the display refresh rate while pressed, and for `idleMs` more after release.
   * Call the returned function to remove it.
   */
  onFrame(listener: FrameListener): () => void;
}

// 사용자는 removeGroup()으로 없앤다.
interface GroupHandle extends ControllerGroup {
  members(): Controller[];
  onMembersChange(listener: () => void): () => void;
  destroy(): void;
}

// 사용자 코드는 Fullrate를 거쳐서만 쓴다.
// init이 받은 config 객체는 configure()가 그 자리에서 고친다. 드라이버는 값을 복사해 두지 않고 쓸 때마다 읽는다.
interface Driver {
  readonly kind: DriverKind;
  // 그룹과 그리기가 함께 쓴다. init 뒤에 읽는다.
  readonly clock: FrameClock;
  init(config: ResolvedConfig): void;
  group(config: GroupConfig, name: string): GroupHandle;
  destroy(): void;
}

export type {
  ActivePointer,
  Axis,
  Controller,
  ControllerGroup,
  ControllerId,
  Driver,
  ElementConfig,
  ElementEntry,
  Frame,
  FrameListener,
  FullrateEvent,
  GroupConfig,
  GroupHandle,
  GroupSettings,
  Lock,
  Pinch,
  Point,
  Rect,
  ScrollConfig,
  ScrollFrame,
  ScrollHandle,
  ScrollListener,
  ScrollSource,
};
