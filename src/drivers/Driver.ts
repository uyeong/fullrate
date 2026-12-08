import type { DriverKind, ResolvedConfig } from '../config/config';
import type { FrameClock } from '../core/clock';

/** 'either'는 tapSlop을 처음 넘을 때 더 많이 움직인 축 하나로 잠근다. */
type Axis = 'x' | 'y' | 'both' | 'either';
type Lock = 'x' | 'y';
type ControllerId = string | number;

interface Point {
  x: number;
  y: number;
}

/** 뷰포트 기준 요소의 위치와 크기(CSS 픽셀)다. 워커로도 그대로 보낼 수 있게 평범한 객체로 둔다. */
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ElementConfig {
  element: HTMLElement;
  /** 주지 않으면 그룹에 넣은 순서(0부터)를 쓴다. */
  id?: ControllerId;
  /** 주지 않으면 그룹의 axis를 쓴다. */
  axis?: Axis;
}

/** 요소만 넣으면 id와 axis를 기본값으로 쓴다. canvas, img, input처럼 자식을 그리지 않는 요소는 받지 않는다. */
type ElementEntry = HTMLElement | ElementConfig;

type FrameListener = (frame: Frame) => void;

interface GroupSettings {
  /** 기본값은 'both'다. */
  axis?: Axis;
  /** 기본값은 false다. 켜면 두 번째 포인터를 핀치로 받는다. scroll 드라이버는 터치 이벤트로 읽으므로 iOS에서는 1초에 60번이다. */
  pinch?: boolean;
}

interface GroupConfig extends GroupSettings {
  elements?: ElementEntry[];
  onFrame?: FrameListener;
}

/**
 * 모든 이벤트가 같은 필드를 갖는다. 앱이 이벤트 종류마다 마지막 값을 따로 기억하지 않아도 된다.
 * - point: 뷰포트 기준 위치(clientX, clientY)다. 축 제한을 받지 않는다.
 * - offset: 누른 뒤로 포인터가 실제로 움직인 거리(CSS 픽셀)다. 오른쪽과 아래쪽이 양수다.
 *   요소 크기와 상관없이 제한이 없고, 소수일 수 있다. 막힌 축의 값은 0이다.
 *   scroll 드라이버는 터치 슬롭과 끝단 바운스를 보정해 pointer 드라이버와 같은 값을 낸다.
 * - at: 입력이 일어난 시각(ms)이다. 기준 시계는 performance.now()다.
 * - rect: 누를 때 잰 요소의 영역(뷰포트 기준)이다. 누르는 동안 요소가 움직여도 누른 시점의 값을 준다.
 */
interface EventBase {
  id: ControllerId;
  point: Point;
  offset: Point;
  at: number;
  rect: Rect;
}

/**
 * moved는 포인터 위치가 바뀔 때마다 발생해 시간순으로 쌓인다. 한 프레임에 여러 개가 발생할 수 있고, 포인터가 멈춰 있으면 발생하지 않는다.
 * velocity는 초당 CSS 픽셀이다. 포인터를 멈췄다 떼면 0에 가깝다.
 * tap은 슬롭(tapSlop) 안에서 뗐는지를 알린다. 끌고 난 뒤에는 요소에 click이 발생하지 않는다. 탭일 때에만 발생한다.
 * 끌고 난 뒤 300ms 안에 오는 포인터의 click만 막는다. 키보드로 일어난 click(detail 0)은 막지 않는다.
 * 손을 뗀 위치가 마지막 moved와 다르면 moved를 먼저 알리므로, released의 offset은 마지막 moved와 같다.
 * cancelled는 브라우저나 다른 제스처가 입력을 가져갔다는 뜻이다. 그때까지의 값을 함께 준다.
 */
type FullrateEvent =
  | (EventBase & { kind: 'pressed' })
  /** delta는 직전 이벤트 뒤로 offset이 바뀐 만큼이다. moved의 delta를 모두 더하면 offset이다. */
  | (EventBase & { kind: 'moved'; delta: Point })
  | (EventBase & {
      kind: 'released';
      velocity: Point;
      lock: Lock | null;
      tap: boolean;
    })
  | (EventBase & { kind: 'cancelled'; velocity: Point; lock: Lock | null });

interface ActivePointer {
  id: ControllerId;
  point: Point;
  offset: Point;
  velocity: Point;
  /** axis가 'either'일 때 잠근 축이다. 슬롭을 넘기 전이나 다른 axis면 null이다. */
  lock: Lock | null;
  /** 이벤트의 rect와 같은 값이다. */
  rect: Rect;
}

/** 위치는 뷰포트 기준이다. */
interface Pinch {
  /** 핀치마다 1씩 늘어난다. */
  id: number;
  /** 핀치를 시작할 때 두 포인터의 가운데다. */
  origin: Point;
  center: Point;
  /** 지금 두 포인터 사이의 거리를 핀치를 시작할 때의 거리로 나눈 값이다. */
  scale: number;
}

interface Frame {
  /** 이 프레임을 만드는 시각(ms)이다. 기준 시계는 performance.now()이고, 같은 Fullrate의 그룹은 같은 값을 받는다. */
  now: number;
  /** 지난 프레임 뒤에 쌓인 이벤트다. 모두 at <= now다. */
  events: FullrateEvent[];
  /** 누르고 있지 않으면 null이다. */
  pointer: ActivePointer | null;
  /** pinch를 켠 그룹에 두 포인터가 닿아 있을 때만 값이 있다. 핀치하는 동안에도 pointer는 첫 포인터를 따른다. */
  pinch: Pinch | null;
}

interface Controller {
  readonly id: ControllerId;
  readonly element: HTMLElement;
}

/**
 * 이미 있는 스크롤 영역의 위치다. 오버레이를 덮지 않으므로 네이티브 스크롤, 스냅, 관성, 바운스가 그대로 남는다.
 * position은 scrollLeft와 scrollTop, max는 스크롤할 수 있는 가장 먼 위치, velocity는 초당 CSS 픽셀이다.
 */
interface ScrollFrame {
  now: number;
  position: Point;
  velocity: Point;
  max: Point;
}

type ScrollListener = (frame: ScrollFrame) => void;

interface ScrollConfig {
  element: HTMLElement;
  onFrame?: ScrollListener;
}

/**
 * 스크롤되는 동안 그룹과 같은 시계로 프레임마다 위치를 읽고, 멈춘 뒤 idleMs 동안 더 알린다.
 * 메서드는 선언(ScrollConfig)과 같은 모양의 값을 받는다.
 */
interface ScrollSource {
  readonly element: HTMLElement;
  /** 반환값인 함수를 호출하면 그만 받는다. */
  onFrame(listener: ScrollListener): () => void;
}

/** 사용자는 removeScroll()로 없앤다. */
interface ScrollHandle extends ScrollSource {
  /** 그리기가 스크롤하지 않을 때도 위치를 넘길 때 쓴다. */
  current(now: number): ScrollFrame;
  destroy(): void;
}

/**
 * 그룹 하나는 포인터 하나만 이벤트로 다룬다. 누르는 동안 다른 포인터는 무시하고, pinch를 켠 그룹만 두 번째 포인터를 핀치로 받는다.
 * 메서드는 선언(GroupConfig)과 같은 모양의 값을 받는다.
 */
interface ControllerGroup {
  /** 이미 넣은 요소면 오류를 던진다. */
  add(entry: ElementEntry): Controller;
  /** 누르는 동안 요소를 빼면 cancelled를 알린다. 그룹에 없는 요소면 오류를 던진다. */
  remove(element: HTMLElement): void;
  /** 바꾼 axis는 다음 pressed 이벤트부터 적용한다. */
  configure(settings: GroupSettings): void;
  /**
   * 누르는 동안 화면 주사율에 맞춰 호출하고, 손을 뗀 뒤에도 idleMs 동안 더 호출한다.
   * 반환값인 함수를 호출하면 그만 받는다.
   */
  onFrame(listener: FrameListener): () => void;
}

/** 사용자는 removeGroup()으로 없앤다. */
interface GroupHandle extends ControllerGroup {
  members(): Controller[];
  destroy(): void;
}

/**
 * 사용자 코드는 Fullrate를 거쳐서만 쓴다.
 * init이 받은 config 객체는 configure()가 그 자리에서 고친다. 드라이버는 값을 복사해 두지 않고 쓸 때마다 읽는다.
 */
interface Driver {
  readonly kind: DriverKind;
  /** 그룹과 그리기가 함께 쓴다. init 뒤에 읽는다. */
  readonly clock: FrameClock;
  init(config: ResolvedConfig): void;
  group(config: GroupConfig): GroupHandle;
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
